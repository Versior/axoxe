// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service_test

import (
	"strings"
	"testing"

	commonService "github.com/lin-snow/ech0/internal/service/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseWebsitePreview_OpenGraphAndRelativeAssets(t *testing.T) {
	htmlBody := `<!doctype html>
<html>
<head>
  <title>Fallback Title</title>
  <meta name="description" content="Plain description" />
  <meta property="og:title" content="  Rich   OG Title  " />
  <meta property="og:description" content="Deep dive into   AXOXE notes." />
  <meta property="og:image" content="/assets/cover.png" />
  <meta property="og:site_name" content="AXOXE Journal" />
  <link rel="icon" href="/icons/favicon.svg" />
  <link rel="apple-touch-icon" href="/icons/touch.png" />
</head>
<body><p>Hello</p></body>
</html>`

	got, err := commonService.ParseWebsitePreview("https://www.example.com/posts/hello", []byte(htmlBody))
	require.NoError(t, err)

	assert.Equal(t, "https://www.example.com/posts/hello", got.URL)
	assert.Equal(t, "Rich OG Title", got.Title)
	assert.Equal(t, "Deep dive into AXOXE notes.", got.Description)
	assert.Equal(t, "https://www.example.com/assets/cover.png", got.Image)
	assert.Equal(t, "https://www.example.com/icons/touch.png", got.Favicon)
	assert.Equal(t, "AXOXE Journal", got.SiteName)
}

func TestParseWebsitePreview_FallbacksAndUnsafeSchemes(t *testing.T) {
	htmlBody := `<!doctype html>
<html>
<head>
  <title>Minimal Page</title>
  <meta property="og:image" content="javascript:alert(1)" />
  <link rel="icon" href="data:image/svg+xml,<svg/>" />
</head>
<body></body>
</html>`

	got, err := commonService.ParseWebsitePreview("https://blog.axoxe.dev/post/1", []byte(htmlBody))
	require.NoError(t, err)

	assert.Equal(t, "Minimal Page", got.Title)
	assert.Empty(t, got.Description)
	assert.Empty(t, got.Image)
	assert.Equal(t, "https://blog.axoxe.dev/favicon.ico", got.Favicon)
	assert.Equal(t, "blog.axoxe.dev", got.SiteName)
}

func TestParseWebsitePreview_TruncatesLongDescription(t *testing.T) {
	longDesc := strings.Repeat("好", 300)
	htmlBody := `<head><title>Long</title><meta name="description" content="` + longDesc + `"></head>`

	got, err := commonService.ParseWebsitePreview("https://example.com/", []byte(htmlBody))
	require.NoError(t, err)

	assert.True(t, strings.HasSuffix(got.Description, "…"))
	assert.LessOrEqual(t, len([]rune(got.Description)), 241)
}
