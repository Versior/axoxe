// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package middleware

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGzipMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(Gzip())

	largePayload := strings.Repeat(`{"msg":"hello axoxe gzip test"}`, 120)
	r.GET("/api/large", func(c *gin.Context) {
		c.Data(http.StatusOK, "application/json; charset=utf-8", []byte(largePayload))
	})
	r.GET("/api/small", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})
	r.GET("/api/sse", func(c *gin.Context) {
		c.Header("Content-Type", "text/event-stream")
		_, _ = c.Writer.Write([]byte("data: " + strings.Repeat("a", 2048) + "\n\n"))
		c.Writer.Flush()
	})
	r.GET("/api/binary", func(c *gin.Context) {
		c.Data(http.StatusOK, "image/jpeg", []byte(strings.Repeat("x", 2048)))
	})

	t.Run("compresses large JSON when Accept-Encoding includes gzip", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/large", nil)
		req.Header.Set("Accept-Encoding", "gzip, deflate")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "gzip", rec.Header().Get("Content-Encoding"))
		assert.Contains(t, rec.Header().Get("Vary"), "Accept-Encoding")
		assert.Less(t, rec.Body.Len(), len(largePayload)/3)

		gr, err := gzip.NewReader(rec.Body)
		require.NoError(t, err)
		defer func() { _ = gr.Close() }()
		raw, err := io.ReadAll(gr)
		require.NoError(t, err)
		assert.Equal(t, largePayload, string(raw))
	})

	t.Run("skips small JSON payloads", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/small", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Empty(t, rec.Header().Get("Content-Encoding"))
		assert.Contains(t, rec.Body.String(), `"ok":true`)
	})

	t.Run("passes through SSE streams uncompressed", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/sse", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Empty(t, rec.Header().Get("Content-Encoding"))
		assert.True(t, strings.HasPrefix(rec.Body.String(), "data: "))
	})

	t.Run("passes through already-compressed binary media", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/binary", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Empty(t, rec.Header().Get("Content-Encoding"))
		assert.Equal(t, 2048, rec.Body.Len())
	})
}
