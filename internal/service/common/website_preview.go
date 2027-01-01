// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	commonModel "github.com/lin-snow/ech0/internal/model/common"
	urlUtil "github.com/lin-snow/ech0/internal/util/url"
	"github.com/lin-snow/ech0/pkg/egress"
	"golang.org/x/net/html"
)

const (
	websitePreviewFetchLimit = 8 * time.Second
	maxPreviewTitleRunes     = 140
	maxPreviewDescRunes      = 240
	maxPreviewSiteNameRunes  = 64
	websitePreviewUA         = "Mozilla/5.0 (compatible; AXOXE-LinkPreview/1.0; +https://github.com/lin-snow/Ech0)"
)

func (s *CommonService) GetWebsitePreview(_ context.Context, websiteURL string) (commonModel.WebsitePreviewDto, error) {
	cleaned := urlUtil.TrimURL(strings.TrimSpace(websiteURL))
	if cleaned == "" {
		return commonModel.WebsitePreviewDto{}, errors.New("website_url is required")
	}
	parsed, err := url.Parse(cleaned)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return commonModel.WebsitePreviewDto{}, errors.New("invalid website_url")
	}

	cacheKey := "website_preview:" + cleaned
	return s.cache.ReadThrough(
		cacheKey,
		1,
		func() (commonModel.WebsitePreviewDto, error) {
			body, fetchErr := egress.Fetch(
				cleaned,
				"GET",
				egress.Header{Header: "User-Agent", Content: websitePreviewUA},
				websitePreviewFetchLimit,
			)
			if fetchErr != nil {
				return commonModel.WebsitePreviewDto{}, fetchErr
			}

			preview, parseErr := ParseWebsitePreview(cleaned, body)
			if parseErr != nil {
				return commonModel.WebsitePreviewDto{}, parseErr
			}
			return preview, nil
		},
	)
}

// ParseWebsitePreview extracts Open Graph / Twitter / standard HTML metadata from
// an already-fetched page body and resolves relative asset URLs safely.
func ParseWebsitePreview(rawURL string, body []byte) (commonModel.WebsitePreviewDto, error) {
	base, err := url.Parse(rawURL)
	if err != nil || base.Host == "" {
		return commonModel.WebsitePreviewDto{}, fmt.Errorf("invalid base URL: %w", err)
	}

	doc, err := html.Parse(bytes.NewReader(body))
	if err != nil {
		return commonModel.WebsitePreviewDto{}, fmt.Errorf("parse HTML failed: %w", err)
	}

	meta := extractedPageMeta{}
	walkPreviewNodes(doc, &meta)

	title := firstNonEmpty(meta.ogTitle, meta.twitterTitle, meta.htmlTitle, stripWWW(base.Hostname()))
	description := firstNonEmpty(meta.ogDescription, meta.twitterDescription, meta.metaDescription)
	image := resolveSafeHTTPURL(base, firstNonEmpty(meta.ogImage, meta.twitterImage))
	favicon := resolveSafeHTTPURL(base, meta.iconHref)
	if favicon == "" && base.Scheme != "" && base.Host != "" {
		favicon = base.Scheme + "://" + base.Host + "/favicon.ico"
	}
	siteName := firstNonEmpty(meta.ogSiteName, stripWWW(base.Hostname()))

	return commonModel.WebsitePreviewDto{
		URL:         rawURL,
		Title:       truncateRunes(collapseSpace(title), maxPreviewTitleRunes),
		Description: truncateRunes(collapseSpace(description), maxPreviewDescRunes),
		Image:       image,
		Favicon:     favicon,
		SiteName:    truncateRunes(collapseSpace(siteName), maxPreviewSiteNameRunes),
	}, nil
}

type extractedPageMeta struct {
	htmlTitle          string
	ogTitle            string
	twitterTitle       string
	ogDescription      string
	twitterDescription string
	metaDescription    string
	ogImage            string
	twitterImage       string
	ogSiteName         string
	iconHref           string
	iconPriority       int
}

func walkPreviewNodes(n *html.Node, out *extractedPageMeta) {
	if n.Type == html.ElementNode {
		switch n.Data {
		case "title":
			if out.htmlTitle == "" && n.FirstChild != nil {
				out.htmlTitle = strings.TrimSpace(n.FirstChild.Data)
			}
		case "meta":
			collectMetaTag(n, out)
		case "link":
			collectLinkTag(n, out)
		case "body":
			// All standard head metadata lives before <body>; stop early on large documents.
			if out.ogTitle != "" || out.htmlTitle != "" {
				return
			}
		}
	}

	for c := n.FirstChild; c != nil; c = c.NextSibling {
		walkPreviewNodes(c, out)
	}
}

func collectMetaTag(n *html.Node, out *extractedPageMeta) {
	var prop, name, content string
	for _, attr := range n.Attr {
		switch strings.ToLower(attr.Key) {
		case "property":
			prop = strings.ToLower(strings.TrimSpace(attr.Val))
		case "name":
			name = strings.ToLower(strings.TrimSpace(attr.Val))
		case "content":
			content = strings.TrimSpace(attr.Val)
		}
	}
	if content == "" {
		return
	}

	key := prop
	if key == "" {
		key = name
	}

	switch key {
	case "og:title":
		if out.ogTitle == "" {
			out.ogTitle = content
		}
	case "twitter:title":
		if out.twitterTitle == "" {
			out.twitterTitle = content
		}
	case "og:description":
		if out.ogDescription == "" {
			out.ogDescription = content
		}
	case "twitter:description":
		if out.twitterDescription == "" {
			out.twitterDescription = content
		}
	case "description":
		if out.metaDescription == "" {
			out.metaDescription = content
		}
	case "og:image", "og:image:secure_url":
		if out.ogImage == "" {
			out.ogImage = content
		}
	case "twitter:image", "twitter:image:src":
		if out.twitterImage == "" {
			out.twitterImage = content
		}
	case "og:site_name":
		if out.ogSiteName == "" {
			out.ogSiteName = content
		}
	}
}

func collectLinkTag(n *html.Node, out *extractedPageMeta) {
	var rel, href string
	for _, attr := range n.Attr {
		switch strings.ToLower(attr.Key) {
		case "rel":
			rel = strings.ToLower(strings.TrimSpace(attr.Val))
		case "href":
			href = strings.TrimSpace(attr.Val)
		}
	}
	if rel == "" || href == "" {
		return
	}

	priority := 0
	switch {
	case rel == "apple-touch-icon" || rel == "apple-touch-icon-precomposed":
		priority = 3
	case rel == "icon":
		priority = 2
	case strings.Contains(rel, "icon"):
		priority = 1
	}
	if priority > out.iconPriority {
		out.iconPriority = priority
		out.iconHref = href
	}
}

func resolveSafeHTTPURL(base *url.URL, raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	ref, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	resolved := base.ResolveReference(ref)
	if resolved.Scheme != "http" && resolved.Scheme != "https" {
		return ""
	}
	if resolved.Host == "" {
		return ""
	}
	return resolved.String()
}

func stripWWW(host string) string {
	return strings.TrimPrefix(strings.ToLower(strings.TrimSpace(host)), "www.")
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func collapseSpace(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

func truncateRunes(s string, maxRunes int) string {
	if maxRunes <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	return strings.TrimSpace(string(runes[:maxRunes])) + "…"
}
