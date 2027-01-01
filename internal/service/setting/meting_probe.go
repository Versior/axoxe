// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	neturl "net/url"
	"strings"
	"sync"
	"time"

	commonModel "github.com/lin-snow/ech0/internal/model/common"
	model "github.com/lin-snow/ech0/internal/model/setting"
	"github.com/lin-snow/ech0/pkg/egress"
	"github.com/lin-snow/ech0/pkg/viewer"
)

const (
	metingMaxEndpoints     = 20
	metingProbeConcurrency = 6
	metingProbeTimeout     = 6 * time.Second
	metingMaxJSONBodyBytes = 1 << 20 // 1 MiB
	metingProbeAudioBytes  = 1024
	metingProbeNeteaseID   = "1901371647"
	metingProbeTencentID   = "004Z8Ihr0JIu5s"
	metingProbeUserAgent   = "AXOXE-Meting-Probe/1.0"
)

type metingTrackPayload struct {
	Name  string `json:"name"`
	Title string `json:"title"`
	URL   string `json:"url"`
}

func sanitizeMetingAPIs(raw []string) []string {
	if len(raw) == 0 {
		return nil
	}
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		if !isValidMetingEndpointSyntax(trimmed) {
			continue
		}
		if _, exists := seen[trimmed]; exists {
			continue
		}
		seen[trimmed] = struct{}{}
		out = append(out, trimmed)
		if len(out) >= metingMaxEndpoints {
			break
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func isValidMetingEndpointSyntax(raw string) bool {
	// Replace template placeholders with safe literals before parsing.
	normalized := strings.NewReplacer(
		":server", "netease",
		":type", "song",
		":id", "1",
		":auth", "0",
		":r", "0",
	).Replace(raw)
	parsed, err := neturl.Parse(normalized)
	if err != nil {
		return false
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return false
	}
	return parsed.Host != ""
}

func buildMetingProbeURL(endpoint, server, songID string) (string, error) {
	trimmed := strings.TrimSpace(endpoint)
	if trimmed == "" {
		return "", errors.New("empty endpoint")
	}
	if strings.Contains(trimmed, ":server") || strings.Contains(trimmed, ":type") || strings.Contains(trimmed, ":id") {
		rendered := strings.NewReplacer(
			":server", neturl.QueryEscape(server),
			":type", "song",
			":id", neturl.QueryEscape(songID),
			":auth", "",
			":r", fmt.Sprintf("%d", time.Now().UnixMilli()),
		).Replace(trimmed)
		parsed, err := neturl.Parse(rendered)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return "", errors.New("invalid endpoint url")
		}
		return parsed.String(), nil
	}

	parsed, err := neturl.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return "", errors.New("invalid endpoint url")
	}
	q := parsed.Query()
	q.Set("server", server)
	q.Set("type", "song")
	q.Set("id", songID)
	parsed.RawQuery = q.Encode()
	return parsed.String(), nil
}

func (settingService *SettingService) TestMetingEndpoints(
	ctx context.Context,
	dto *model.TestMetingEndpointsDto,
) (model.TestMetingEndpointsResult, error) {
	userid := viewer.MustFromContext(ctx).UserID()
	user, err := settingService.commonService.CommonGetUserByUserId(ctx, userid)
	if err != nil {
		return model.TestMetingEndpointsResult{}, err
	}
	if !user.IsAdmin {
		return model.TestMetingEndpointsResult{}, errors.New(commonModel.NO_PERMISSION_DENIED)
	}

	endpoints := collectProbeEndpoints(dto)
	if len(endpoints) == 0 {
		return model.TestMetingEndpointsResult{Results: []model.MetingEndpointProbeResult{}}, nil
	}

	client := egress.NewClient(egress.Guard(), egress.Timeout(metingProbeTimeout))
	return probeMetingEndpoints(ctx, endpoints, client, egress.Validate), nil
}

func collectProbeEndpoints(dto *model.TestMetingEndpointsDto) []string {
	if dto == nil || len(dto.Endpoints) == 0 {
		return nil
	}
	seen := make(map[string]struct{}, len(dto.Endpoints))
	out := make([]string, 0, len(dto.Endpoints))
	for _, ep := range dto.Endpoints {
		trimmed := strings.TrimSpace(ep)
		if trimmed == "" {
			continue
		}
		if _, exists := seen[trimmed]; exists {
			continue
		}
		seen[trimmed] = struct{}{}
		out = append(out, trimmed)
		if len(out) >= metingMaxEndpoints {
			break
		}
	}
	return out
}

func probeMetingEndpoints(
	ctx context.Context,
	endpoints []string,
	client *http.Client,
	validateURL func(string) error,
) model.TestMetingEndpointsResult {
	results := make([]model.MetingEndpointProbeResult, len(endpoints))
	sem := make(chan struct{}, metingProbeConcurrency)
	var wg sync.WaitGroup

	for i, ep := range endpoints {
		wg.Add(1)
		go func(idx int, endpoint string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			results[idx] = probeSingleMetingEndpoint(ctx, endpoint, client, validateURL)
		}(i, ep)
	}
	wg.Wait()
	return model.TestMetingEndpointsResult{Results: results}
}

func probeSingleMetingEndpoint(
	ctx context.Context,
	endpoint string,
	client *http.Client,
	validateURL func(string) error,
) model.MetingEndpointProbeResult {
	var neteaseRes, tencentRes model.MetingPlatformProbeResult
	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		neteaseRes = probeMetingPlatform(ctx, endpoint, "netease", metingProbeNeteaseID, client, validateURL)
	}()
	go func() {
		defer wg.Done()
		tencentRes = probeMetingPlatform(ctx, endpoint, "tencent", metingProbeTencentID, client, validateURL)
	}()
	wg.Wait()

	ok := neteaseRes.OK || tencentRes.OK
	latency := pickBestLatency(neteaseRes, tencentRes)
	return model.MetingEndpointProbeResult{
		Endpoint:  endpoint,
		OK:        ok,
		LatencyMs: latency,
		Netease:   neteaseRes,
		Tencent:   tencentRes,
	}
}

func pickBestLatency(a, b model.MetingPlatformProbeResult) int64 {
	if a.OK && b.OK {
		if a.LatencyMs <= b.LatencyMs {
			return a.LatencyMs
		}
		return b.LatencyMs
	}
	if a.OK {
		return a.LatencyMs
	}
	if b.OK {
		return b.LatencyMs
	}
	if a.LatencyMs > b.LatencyMs {
		return a.LatencyMs
	}
	return b.LatencyMs
}

func probeMetingPlatform(
	ctx context.Context,
	endpoint, server, songID string,
	client *http.Client,
	validateURL func(string) error,
) model.MetingPlatformProbeResult {
	start := time.Now()
	probeURL, err := buildMetingProbeURL(endpoint, server, songID)
	if err != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			Error:     err.Error(),
		}
	}
	if validateURL != nil {
		if err := validateURL(probeURL); err != nil {
			return model.MetingPlatformProbeResult{
				LatencyMs: time.Since(start).Milliseconds(),
				Error:     "blocked or invalid url",
			}
		}
	}

	reqCtx, cancel := context.WithTimeout(ctx, metingProbeTimeout)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, probeURL, nil)
	if err != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			Error:     "request build failed",
		}
	}
	req.Header.Set("Accept", "application/json, */*;q=0.8")
	req.Header.Set("User-Agent", metingProbeUserAgent)

	resp, err := client.Do(req)
	if err != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			Error:     summarizeProbeError(err),
		}
	}
	body, readErr := io.ReadAll(io.LimitReader(resp.Body, metingMaxJSONBodyBytes))
	_ = resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			Error:     fmt.Sprintf("HTTP %d", resp.StatusCode),
		}
	}
	if readErr != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			Error:     "failed to read metadata",
		}
	}

	track, err := parseMetingTrackPayload(body)
	if err != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			Error:     err.Error(),
		}
	}

	audioURL, err := resolveAudioURL(probeURL, track.URL)
	if err != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			TrackName: track.Name,
			Error:     err.Error(),
		}
	}
	if validateURL != nil {
		if err := validateURL(audioURL); err != nil {
			return model.MetingPlatformProbeResult{
				LatencyMs: time.Since(start).Milliseconds(),
				TrackName: track.Name,
				Error:     "audio url blocked",
			}
		}
	}

	if err := verifyAudioStream(reqCtx, audioURL, client); err != nil {
		return model.MetingPlatformProbeResult{
			LatencyMs: time.Since(start).Milliseconds(),
			TrackName: track.Name,
			Error:     err.Error(),
		}
	}

	return model.MetingPlatformProbeResult{
		OK:        true,
		LatencyMs: time.Since(start).Milliseconds(),
		TrackName: track.Name,
	}
}

func parseMetingTrackPayload(body []byte) (metingTrackPayload, error) {
	trimmed := strings.TrimSpace(string(body))
	if trimmed == "" {
		return metingTrackPayload{}, errors.New("empty response")
	}

	var list []metingTrackPayload
	if err := json.Unmarshal([]byte(trimmed), &list); err == nil {
		if len(list) == 0 {
			return metingTrackPayload{}, errors.New("empty track list")
		}
		item := list[0]
		if item.Name == "" {
			item.Name = item.Title
		}
		if strings.TrimSpace(item.URL) == "" {
			return item, errors.New("missing audio url")
		}
		return item, nil
	}

	var single metingTrackPayload
	if err := json.Unmarshal([]byte(trimmed), &single); err == nil {
		if single.Name == "" {
			single.Name = single.Title
		}
		if strings.TrimSpace(single.URL) == "" {
			return single, errors.New("missing audio url")
		}
		return single, nil
	}

	return metingTrackPayload{}, errors.New("invalid JSON response")
}

func resolveAudioURL(baseURL, rawAudioURL string) (string, error) {
	candidate := strings.TrimSpace(rawAudioURL)
	if candidate == "" {
		return "", errors.New("missing audio url")
	}
	base, err := neturl.Parse(baseURL)
	if err != nil {
		return "", errors.New("invalid base url")
	}
	parsed, err := neturl.Parse(candidate)
	if err != nil {
		return "", errors.New("invalid audio url")
	}
	resolved := base.ResolveReference(parsed)
	if resolved.Scheme != "http" && resolved.Scheme != "https" || resolved.Host == "" {
		return "", errors.New("invalid audio url")
	}
	return resolved.String(), nil
}

func verifyAudioStream(ctx context.Context, audioURL string, client *http.Client) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, audioURL, nil)
	if err != nil {
		return errors.New("audio request build failed")
	}
	req.Header.Set("Range", fmt.Sprintf("bytes=0-%d", metingProbeAudioBytes-1))
	req.Header.Set("User-Agent", metingProbeUserAgent)

	resp, err := client.Do(req)
	if err != nil {
		return errors.New("audio " + summarizeProbeError(err))
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		return fmt.Errorf("audio HTTP %d", resp.StatusCode)
	}

	contentType := strings.ToLower(strings.TrimSpace(strings.Split(resp.Header.Get("Content-Type"), ";")[0]))
	if strings.HasPrefix(contentType, "text/") || contentType == "application/json" || contentType == "application/xml" {
		return fmt.Errorf("audio returned %s", contentType)
	}

	buf := make([]byte, metingProbeAudioBytes)
	n, readErr := io.ReadFull(resp.Body, buf)
	if readErr != nil && !errors.Is(readErr, io.EOF) && !errors.Is(readErr, io.ErrUnexpectedEOF) {
		return errors.New("audio stream read failed")
	}
	if n == 0 {
		return errors.New("empty audio stream")
	}
	return nil
}

func summarizeProbeError(err error) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return "timeout"
	}
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "timeout") || strings.Contains(msg, "deadline"):
		return "timeout"
	case strings.Contains(msg, "no such host"):
		return "dns lookup failed"
	case strings.Contains(msg, "connection refused"):
		return "connection refused"
	case strings.Contains(msg, "tls") || strings.Contains(msg, "x509") || strings.Contains(msg, "certificate"):
		return "tls error"
	default:
		return "request failed"
	}
}
