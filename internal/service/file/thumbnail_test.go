// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNormalizeThumbWidth(t *testing.T) {
	assert.Equal(t, 800, NormalizeThumbWidth(0))
	assert.Equal(t, 480, NormalizeThumbWidth(320))
	assert.Equal(t, 480, NormalizeThumbWidth(480))
	assert.Equal(t, 800, NormalizeThumbWidth(600))
	assert.Equal(t, 800, NormalizeThumbWidth(800))
	assert.Equal(t, 1200, NormalizeThumbWidth(1600))
}

func TestBuildThumbnailJPEG_ResizesAndCompressesLargePNG(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 1600, 1200))
	var seed uint32 = 0x12345678
	for y := 0; y < 1200; y++ {
		for x := 0; x < 1600; x++ {
			seed ^= seed << 13
			seed ^= seed >> 17
			seed ^= seed << 5
			img.Set(x, y, color.NRGBA{
				R: uint8(seed),
				G: uint8(seed >> 8),
				B: uint8(seed >> 16),
				A: 255,
			})
		}
	}
	var srcBuf bytes.Buffer
	require.NoError(t, png.Encode(&srcBuf, img))
	require.Greater(t, srcBuf.Len(), 500*1024)

	out, err := buildThumbnailJPEG(srcBuf.Bytes(), 800)
	require.NoError(t, err)
	assert.Less(t, len(out), srcBuf.Len()/3)

	decoded, err := jpeg.DecodeConfig(bytes.NewReader(out))
	require.NoError(t, err)
	assert.Equal(t, 800, decoded.Width)
	assert.Equal(t, 600, decoded.Height)
}

func TestBuildThumbnailJPEG_SkipsSmallImage(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 200, 150))
	var srcBuf bytes.Buffer
	require.NoError(t, jpeg.Encode(&srcBuf, img, &jpeg.Options{Quality: 80}))

	_, err := buildThumbnailJPEG(srcBuf.Bytes(), 800)
	assert.ErrorIs(t, err, errThumbFallbackOriginal)
}
