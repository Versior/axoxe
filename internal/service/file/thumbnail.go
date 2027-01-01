// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/color"
	stdDraw "image/draw"
	"image/jpeg"
	_ "image/png"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
	"github.com/lin-snow/ech0/internal/authz"
	"github.com/lin-snow/ech0/internal/config"
	authModel "github.com/lin-snow/ech0/internal/model/auth"
	commonModel "github.com/lin-snow/ech0/internal/model/common"
	fileModel "github.com/lin-snow/ech0/internal/model/file"
	"github.com/lin-snow/ech0/internal/storage"
	logUtil "github.com/lin-snow/ech0/pkg/log"
	"github.com/lin-snow/ech0/pkg/viewer"
	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	thumbWidthSmall   = 480
	thumbWidthMedium  = 800
	thumbWidthLarge   = 1200
	thumbJPEGQuality  = 80
	thumbMaxSourceSz  = 20 << 20   // 20 MiB hard cap to protect low-RAM hosts
	thumbMaxPixels    = 25_000_000 // ~25 MP cap to avoid decode OOM
	thumbSmallSkipSz  = 120 * 1024 // Already lightweight when within target width
	thumbNoShrinkSkip = 250 * 1024 // Skip re-encoding if no resize and already small
	thumbMaxWorkers   = 2          // At most 2 concurrent decodes to bound peak RAM
)

var (
	thumbSem = make(chan struct{}, thumbMaxWorkers)

	thumbFlightMu sync.Mutex
	thumbFlights  = make(map[string]*thumbFlight)
)

type thumbFlight struct {
	done chan struct{}
	path string
	err  error
}

var errThumbFallbackOriginal = errors.New("fallback to original image")

// NormalizeThumbWidth snaps arbitrary requested widths to a fixed set of buckets
// so callers cannot fill disk cache with unbounded width permutations.
func NormalizeThumbWidth(raw int) int {
	switch {
	case raw <= 0:
		return thumbWidthMedium
	case raw <= thumbWidthSmall:
		return thumbWidthSmall
	case raw <= thumbWidthMedium:
		return thumbWidthMedium
	default:
		return thumbWidthLarge
	}
}

func thumbCacheDir() string {
	root := strings.TrimSpace(config.Config().Storage.DataRoot)
	if root == "" {
		root = "data/files"
	}
	return filepath.Join(root, ".thumbs")
}

func safeThumbFileKey(id string) string {
	var b strings.Builder
	b.Grow(len(id))
	for _, r := range id {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func thumbCachePath(id string, width int) string {
	return filepath.Join(thumbCacheDir(), fmt.Sprintf("%s_w%d.jpg", safeThumbFileKey(id), width))
}

func removeThumbnailsForFile(id string) {
	safeID := safeThumbFileKey(id)
	if safeID == "" {
		return
	}
	for _, w := range []int{thumbWidthSmall, thumbWidthMedium, thumbWidthLarge} {
		_ = os.Remove(filepath.Join(thumbCacheDir(), fmt.Sprintf("%s_w%d.jpg", safeID, w)))
	}
}

func isThumbEligible(record *fileModel.File) bool {
	if record == nil {
		return false
	}
	if storage.NormalizeStorageType(record.StorageType) == storage.StorageTypeExternal {
		return false
	}
	ct := strings.ToLower(strings.TrimSpace(record.ContentType))
	if ct != "" {
		if !strings.HasPrefix(ct, "image/") {
			return false
		}
		if ct == "image/gif" || ct == "image/svg+xml" || ct == "image/x-icon" {
			return false
		}
	}
	ext := strings.ToLower(filepath.Ext(record.Key))
	switch ext {
	case ".gif", ".svg", ".ico", ".mp4", ".webm", ".mov", ".mp3", ".m4a", ".wav":
		return false
	}
	return true
}

func (s *FileService) authorizePublicOrPrivateFile(ctx context.Context, record *fileModel.File) (isPrivateOnly bool, ok bool) {
	hasPrivate, hasPublic, err := s.GetEchoFileVisibility(ctx, record.ID)
	if err != nil {
		return false, false
	}
	if !hasPrivate || hasPublic {
		return false, true
	}

	v := viewer.MustFromContext(ctx)
	if v.IsAdmin() || authz.Has(v.Scopes(), authz.ScopeEchoPrivate) {
		return true, true
	}
	if v.TokenType() == authModel.TokenTypeSession && v.UserID() != "" {
		if record.UserID != "" && record.UserID == v.UserID() {
			return true, true
		}
		user, userErr := s.commonRepository.GetUserByUserId(ctx, v.UserID())
		if userErr == nil && user.IsAdmin {
			return true, true
		}
	}
	return true, false
}

func (s *FileService) ServeThumbnail(ctx *gin.Context, id string, requestedWidth int) {
	requestCtx := ctx.Request.Context()
	if safeThumbFileKey(id) == "" {
		ctx.Status(http.StatusBadRequest)
		return
	}

	fileRecord, err := s.fileRepository.GetByID(requestCtx, id)
	if err != nil || fileRecord == nil {
		ctx.Status(http.StatusNotFound)
		return
	}

	isPrivateOnly, allowed := s.authorizePublicOrPrivateFile(requestCtx, fileRecord)
	if !allowed {
		ctx.Status(http.StatusNotFound)
		return
	}

	if isPrivateOnly {
		ctx.Header("Cache-Control", "private, max-age=3600")
	} else {
		ctx.Header("Cache-Control", "public, max-age=31536000, immutable")
	}

	width := NormalizeThumbWidth(requestedWidth)
	if !isThumbEligible(fileRecord) {
		redirectOriginalFile(ctx, fileRecord)
		return
	}
	if fileRecord.Width > 0 && fileRecord.Width <= width && fileRecord.Size > 0 && fileRecord.Size <= thumbSmallSkipSz {
		redirectOriginalFile(ctx, fileRecord)
		return
	}

	cachePath := thumbCachePath(fileRecord.ID, width)
	if info, statErr := os.Stat(cachePath); statErr == nil && info.Size() > 0 {
		ctx.Header("Content-Type", "image/jpeg")
		http.ServeFile(ctx.Writer, ctx.Request, cachePath)
		return
	}

	generatedPath, genErr := s.ensureThumbnail(requestCtx, fileRecord, width, cachePath)
	if genErr != nil {
		if !errors.Is(genErr, errThumbFallbackOriginal) {
			logUtil.GetLogger().Warn(
				"thumbnail generation failed; falling back to original image",
				slog.String("file_id", fileRecord.ID),
				slog.Int("width", width),
				logUtil.Err(genErr),
			)
		}
		redirectOriginalFile(ctx, fileRecord)
		return
	}

	ctx.Header("Content-Type", "image/jpeg")
	http.ServeFile(ctx.Writer, ctx.Request, generatedPath)
}

func redirectOriginalFile(ctx *gin.Context, record *fileModel.File) {
	target := strings.TrimSpace(record.URL)
	if target == "" {
		ctx.Status(http.StatusNotFound)
		return
	}
	if strings.HasPrefix(target, "/files/") {
		target = "/api" + target
	}
	ctx.Redirect(http.StatusTemporaryRedirect, target)
}

func (s *FileService) ensureThumbnail(
	ctx context.Context,
	record *fileModel.File,
	width int,
	cachePath string,
) (string, error) {
	flightKey := record.ID + ":" + strconv.Itoa(width)

	thumbFlightMu.Lock()
	if existing, ok := thumbFlights[flightKey]; ok {
		thumbFlightMu.Unlock()
		select {
		case <-existing.done:
			return existing.path, existing.err
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
	flight := &thumbFlight{done: make(chan struct{})}
	thumbFlights[flightKey] = flight
	thumbFlightMu.Unlock()

	defer func() {
		close(flight.done)
		thumbFlightMu.Lock()
		delete(thumbFlights, flightKey)
		thumbFlightMu.Unlock()
	}()

	select {
	case thumbSem <- struct{}{}:
		defer func() { <-thumbSem }()
	case <-ctx.Done():
		flight.err = ctx.Err()
		return "", flight.err
	}

	// Re-check disk cache after acquiring the worker slot.
	if info, err := os.Stat(cachePath); err == nil && info.Size() > 0 {
		flight.path = cachePath
		return cachePath, nil
	}

	normalizedStorageType := storage.NormalizeStorageType(record.StorageType)
	reader, err := s.getSelector().Get(ctx, normalizedStorageType, record.Key)
	if err != nil {
		flight.err = err
		return "", err
	}
	defer func() { _ = reader.Close() }()

	rawBytes, err := io.ReadAll(io.LimitReader(reader, thumbMaxSourceSz+1))
	if err != nil {
		flight.err = err
		return "", err
	}
	if len(rawBytes) == 0 || len(rawBytes) > thumbMaxSourceSz {
		flight.err = errThumbFallbackOriginal
		return "", flight.err
	}

	encoded, err := buildThumbnailJPEG(rawBytes, width)
	if err != nil {
		flight.err = err
		return "", err
	}

	if err := os.MkdirAll(filepath.Dir(cachePath), 0o750); err != nil {
		flight.err = err
		return "", err
	}
	tmpFile, err := os.CreateTemp(filepath.Dir(cachePath), "thumb-*.tmp")
	if err != nil {
		flight.err = err
		return "", err
	}
	tmpPath := tmpFile.Name()
	if _, err := tmpFile.Write(encoded); err != nil {
		_ = tmpFile.Close()
		_ = os.Remove(tmpPath)
		flight.err = err
		return "", err
	}
	if err := tmpFile.Close(); err != nil {
		_ = os.Remove(tmpPath)
		flight.err = err
		return "", err
	}
	if err := os.Rename(tmpPath, cachePath); err != nil {
		_ = os.Remove(tmpPath)
		flight.err = err
		return "", err
	}

	flight.path = cachePath
	return cachePath, nil
}

func buildThumbnailJPEG(rawBytes []byte, targetWidth int) ([]byte, error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(rawBytes))
	if err != nil {
		return nil, err
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || int64(cfg.Width)*int64(cfg.Height) > thumbMaxPixels {
		return nil, errThumbFallbackOriginal
	}
	if cfg.Width <= targetWidth && len(rawBytes) <= thumbNoShrinkSkip {
		return nil, errThumbFallbackOriginal
	}

	src, _, err := image.Decode(bytes.NewReader(rawBytes))
	if err != nil {
		return nil, err
	}

	dstW := cfg.Width
	dstH := cfg.Height
	if cfg.Width > targetWidth {
		dstW = targetWidth
		dstH = max(1, int(int64(cfg.Height)*int64(targetWidth)/int64(cfg.Width)))
	}

	// Flatten onto a white canvas so transparent PNGs/WebPs never render with a black background.
	dst := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
	stdDraw.Draw(dst, dst.Bounds(), &image.Uniform{C: color.White}, image.Point{}, stdDraw.Src)
	if dstW != cfg.Width || dstH != cfg.Height {
		xdraw.BiLinear.Scale(dst, dst.Bounds(), src, src.Bounds(), stdDraw.Over, nil)
	} else {
		stdDraw.Draw(dst, dst.Bounds(), src, src.Bounds().Min, stdDraw.Over)
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, dst, &jpeg.Options{Quality: thumbJPEGQuality}); err != nil {
		return nil, err
	}
	if out.Len() >= len(rawBytes) && dstW == cfg.Width {
		return nil, errThumbFallbackOriginal
	}
	return out.Bytes(), nil
}

func (s *FileService) requireAdminForThumbOps(ctx context.Context) error {
	userID := viewer.MustFromContext(ctx).UserID()
	if userID == "" {
		return errors.New(commonModel.NO_PERMISSION_DENIED)
	}
	user, err := s.commonRepository.GetUserByUserId(ctx, userID)
	if err != nil {
		return err
	}
	if !user.IsAdmin {
		return errors.New(commonModel.NO_PERMISSION_DENIED)
	}
	return nil
}

func (s *FileService) GetThumbnailCacheStats(ctx context.Context) (commonModel.ThumbCacheStatsDto, error) {
	if err := s.requireAdminForThumbOps(ctx); err != nil {
		return commonModel.ThumbCacheStatsDto{}, err
	}
	entries, err := os.ReadDir(thumbCacheDir())
	if err != nil {
		if os.IsNotExist(err) {
			return commonModel.ThumbCacheStatsDto{}, nil
		}
		return commonModel.ThumbCacheStatsDto{}, err
	}
	var stats commonModel.ThumbCacheStatsDto
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jpg") {
			continue
		}
		info, infoErr := entry.Info()
		if infoErr != nil {
			continue
		}
		stats.FileCount++
		stats.TotalBytes += info.Size()
	}
	return stats, nil
}

func (s *FileService) ClearThumbnailCache(ctx context.Context) (commonModel.ThumbCacheClearDto, error) {
	if err := s.requireAdminForThumbOps(ctx); err != nil {
		return commonModel.ThumbCacheClearDto{}, err
	}
	dir := thumbCacheDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return commonModel.ThumbCacheClearDto{}, nil
		}
		return commonModel.ThumbCacheClearDto{}, err
	}
	var res commonModel.ThumbCacheClearDto
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !strings.HasSuffix(name, ".jpg") && !strings.HasSuffix(name, ".tmp") {
			continue
		}
		var sz int64
		if info, infoErr := entry.Info(); infoErr == nil {
			sz = info.Size()
		}
		if rmErr := os.Remove(filepath.Join(dir, name)); rmErr == nil {
			res.RemovedCount++
			res.FreedBytes += sz
		}
	}
	return res, nil
}

func (s *FileService) WarmThumbnailCache(ctx context.Context) (commonModel.ThumbCacheWarmDto, error) {
	if err := s.requireAdminForThumbOps(ctx); err != nil {
		return commonModel.ThumbCacheWarmDto{}, err
	}
	const warmLimit = 200
	var candidates []fileModel.File
	for _, st := range []storage.StorageType{storage.StorageTypeLocal, storage.StorageTypeObject} {
		files, _, err := s.fileRepository.ListByStorageTypeAndSearch(ctx, string(st), "", 1, warmLimit)
		if err != nil {
			continue
		}
		candidates = append(candidates, files...)
	}

	var result commonModel.ThumbCacheWarmDto
	for i := range candidates {
		if ctx.Err() != nil {
			break
		}
		rec := candidates[i]
		if !isThumbEligible(&rec) {
			continue
		}
		result.Total++
		if rec.Width > 0 && rec.Width <= thumbWidthMedium && rec.Size > 0 && rec.Size <= thumbSmallSkipSz {
			result.Skipped++
			continue
		}
		cachePath := thumbCachePath(rec.ID, thumbWidthMedium)
		if info, err := os.Stat(cachePath); err == nil && info.Size() > 0 {
			result.Skipped++
			continue
		}
		if _, err := s.ensureThumbnail(ctx, &rec, thumbWidthMedium, cachePath); err != nil {
			if errors.Is(err, errThumbFallbackOriginal) {
				result.Skipped++
			} else {
				result.Failed++
			}
		} else {
			result.Generated++
		}
	}
	return result, nil
}
