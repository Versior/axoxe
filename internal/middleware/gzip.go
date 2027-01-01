// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package middleware

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

const gzipMinLength = 1024

var gzipWriterPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
		return w
	},
}

// Gzip compresses text and JSON API responses when the client accepts gzip,
// skipping small payloads, streaming/SSE endpoints, and already-compressed binaries.
func Gzip() gin.HandlerFunc {
	return func(ctx *gin.Context) {
		if !shouldAttemptGzip(ctx.Request) {
			ctx.Next()
			return
		}

		ctx.Header("Vary", appendVaryHeader(ctx.Writer.Header().Get("Vary"), "Accept-Encoding"))
		gw := &gzipResponseWriter{
			ResponseWriter: ctx.Writer,
			statusCode:     http.StatusOK,
		}
		ctx.Writer = gw
		defer gw.finish()

		ctx.Next()
	}
}

func shouldAttemptGzip(req *http.Request) bool {
	if req == nil || req.Method == http.MethodHead {
		return false
	}
	if !strings.Contains(strings.ToLower(req.Header.Get("Accept-Encoding")), "gzip") {
		return false
	}
	if strings.EqualFold(req.Header.Get("Upgrade"), "websocket") {
		return false
	}
	p := req.URL.Path
	switch {
	case strings.HasPrefix(p, "/api/files/"),
		strings.HasPrefix(p, "/api/file/"),
		strings.HasPrefix(p, "/ws"),
		strings.HasPrefix(p, "/api/migration/export/download"):
		return false
	}
	return true
}

func appendVaryHeader(existing, token string) string {
	if existing == "" {
		return token
	}
	for _, part := range strings.Split(existing, ",") {
		if strings.EqualFold(strings.TrimSpace(part), token) {
			return existing
		}
	}
	return existing + ", " + token
}

func isCompressibleContentType(ct string) bool {
	mediaType := strings.ToLower(strings.TrimSpace(strings.Split(ct, ";")[0]))
	if mediaType == "" {
		return true
	}
	switch {
	case strings.HasPrefix(mediaType, "text/event-stream"):
		return false
	case strings.HasPrefix(mediaType, "text/"):
		return true
	case mediaType == "application/json",
		strings.HasSuffix(mediaType, "+json"),
		mediaType == "application/xml",
		strings.HasSuffix(mediaType, "+xml"),
		mediaType == "application/javascript":
		return true
	default:
		return false
	}
}

type gzipResponseWriter struct {
	gin.ResponseWriter
	buf         bytes.Buffer
	gz          *gzip.Writer
	statusCode  int
	wroteHeader bool
	decided     bool
	compressing bool
}

func (w *gzipResponseWriter) WriteHeader(code int) {
	if w.wroteHeader {
		return
	}
	w.statusCode = code
	w.wroteHeader = true
	if code == http.StatusNoContent || code == http.StatusNotModified || (code >= 100 && code < 200) {
		w.decided = true
		w.compressing = false
		w.ResponseWriter.WriteHeader(code)
	}
}

func (w *gzipResponseWriter) WriteHeaderNow() {
	if !w.decided {
		w.startPassthrough()
	}
	w.ResponseWriter.WriteHeaderNow()
}

func (w *gzipResponseWriter) Write(data []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	if w.decided {
		if w.compressing {
			return w.gz.Write(data)
		}
		return w.ResponseWriter.Write(data)
	}

	if w.Header().Get("Content-Encoding") != "" || !isCompressibleContentType(w.Header().Get("Content-Type")) {
		w.startPassthrough()
		return w.ResponseWriter.Write(data)
	}

	_, _ = w.buf.Write(data)
	if w.buf.Len() >= gzipMinLength {
		if err := w.startGzip(); err != nil {
			return 0, err
		}
	}
	return len(data), nil
}

func (w *gzipResponseWriter) WriteString(s string) (int, error) {
	return w.Write([]byte(s))
}

func (w *gzipResponseWriter) Flush() {
	if !w.decided {
		// Streaming responses (like SSE) flush early; never buffer them behind gzip.
		w.startPassthrough()
	}
	if w.compressing && w.gz != nil {
		_ = w.gz.Flush()
	}
	w.ResponseWriter.Flush()
}

func (w *gzipResponseWriter) startPassthrough() {
	if w.decided {
		return
	}
	w.decided = true
	w.compressing = false
	if w.wroteHeader {
		w.ResponseWriter.WriteHeader(w.statusCode)
	}
	if w.buf.Len() > 0 {
		_, _ = w.ResponseWriter.Write(w.buf.Bytes())
		w.buf.Reset()
	}
}

func (w *gzipResponseWriter) startGzip() error {
	w.decided = true
	w.compressing = true
	w.Header().Del("Content-Length")
	w.Header().Set("Content-Encoding", "gzip")
	w.ResponseWriter.WriteHeader(w.statusCode)

	gz := gzipWriterPool.Get().(*gzip.Writer)
	gz.Reset(w.ResponseWriter)
	w.gz = gz

	if w.buf.Len() > 0 {
		_, err := w.gz.Write(w.buf.Bytes())
		w.buf.Reset()
		return err
	}
	return nil
}

func (w *gzipResponseWriter) finish() {
	if !w.decided {
		w.startPassthrough()
		return
	}
	if w.compressing && w.gz != nil {
		_ = w.gz.Close()
		w.gz.Reset(io.Discard)
		gzipWriterPool.Put(w.gz)
		w.gz = nil
	}
}
