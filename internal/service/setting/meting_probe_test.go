// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSanitizeMetingAPIs(t *testing.T) {
	got := sanitizeMetingAPIs([]string{
		"  https://a.example.com/meting/  ",
		"https://a.example.com/meting/",
		"not-a-url",
		"ftp://example.com/meting",
		"https://b.example.com/api?server=:server&type=:type&id=:id",
		"",
	})
	assert.Equal(t, []string{
		"https://a.example.com/meting/",
		"https://b.example.com/api?server=:server&type=:type&id=:id",
	}, got)

	assert.Nil(t, sanitizeMetingAPIs([]string{"", "   ", "javascript:alert(1)"}))
}

func TestBuildMetingProbeURL(t *testing.T) {
	got, err := buildMetingProbeURL("https://api.example.com/meting/", "netease", "12345")
	require.NoError(t, err)
	assert.Contains(t, got, "https://api.example.com/meting/?")
	assert.Contains(t, got, "server=netease")
	assert.Contains(t, got, "type=song")
	assert.Contains(t, got, "id=12345")

	tpl, err := buildMetingProbeURL("https://api.example.com/meting/:server/:type/:id", "tencent", "abc")
	require.NoError(t, err)
	assert.Equal(t, "https://api.example.com/meting/tencent/song/abc", tpl)

	_, err = buildMetingProbeURL("notaurl", "netease", "1")
	require.Error(t, err)
}

func TestProbeMetingEndpoints_StreamVerification(t *testing.T) {
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/healthy":
			server := r.URL.Query().Get("server")
			w.Header().Set("Content-Type", "application/json")
			switch server {
			case "netease":
				_ = json.NewEncoder(w).Encode([]map[string]string{{
					"name": "Lonely Warrior",
					"url":  srv.URL + "/audio/ok.mp3",
				}})
			case "tencent":
				// Simulate QQ Music returning HTTP 200 JSON pointing to an empty text/html page.
				_ = json.NewEncoder(w).Encode([]map[string]string{{
					"name": "Broken QQ",
					"url":  srv.URL + "/audio/fake-html",
				}})
			}
		case "/audio/ok.mp3":
			w.Header().Set("Content-Type", "audio/mpeg")
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write([]byte("ID3\x03\x00\x00\x00\x00\x00\x00audio-bytes"))
		case "/audio/fake-html":
			w.Header().Set("Content-Type", "text/html; charset=UTF-8")
			w.WriteHeader(http.StatusOK)
		case "/dead":
			w.WriteHeader(http.StatusBadGateway)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	res := probeMetingEndpoints(
		context.Background(),
		[]string{srv.URL + "/healthy", srv.URL + "/dead"},
		srv.Client(),
		nil,
	)

	require.Len(t, res.Results, 2)

	healthy := res.Results[0]
	assert.True(t, healthy.OK)
	assert.True(t, healthy.Netease.OK)
	assert.Equal(t, "Lonely Warrior", healthy.Netease.TrackName)
	assert.False(t, healthy.Tencent.OK)
	assert.Contains(t, healthy.Tencent.Error, "text/html")

	dead := res.Results[1]
	assert.False(t, dead.OK)
	assert.False(t, dead.Netease.OK)
	assert.Equal(t, "HTTP 502", dead.Netease.Error)
	assert.False(t, dead.Tencent.OK)
	assert.Equal(t, "HTTP 502", dead.Tencent.Error)
}

func TestProbeMetingEndpoints_SSRFBlocked(t *testing.T) {
	res := probeMetingEndpoints(
		context.Background(),
		[]string{"http://127.0.0.1:9999/meting"},
		http.DefaultClient,
		func(raw string) error {
			if strings.Contains(raw, "127.0.0.1") {
				return errors.New("private ip blocked")
			}
			return nil
		},
	)
	require.Len(t, res.Results, 1)
	assert.False(t, res.Results[0].OK)
	assert.Equal(t, "blocked or invalid url", res.Results[0].Netease.Error)
	assert.Equal(t, "blocked or invalid url", res.Results[0].Tencent.Error)
}
