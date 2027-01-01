// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package service_test

import (
	"context"
	"testing"

	commonModel "github.com/lin-snow/ech0/internal/model/common"
	echoModel "github.com/lin-snow/ech0/internal/model/echo"
	echoService "github.com/lin-snow/ech0/internal/service/echo"
	"github.com/lin-snow/ech0/internal/test/helpers"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
)

func TestGetRelatedEchos_PrivateGuardAndDedupe(t *testing.T) {
	t.Run("anonymous caller cannot inspect private echo related items", func(t *testing.T) {
		repo := newEchoRepoMock(t)
		priv := helpers.NewEcho(func(e *echoModel.Echo) {
			e.ID = echoID
			e.Private = true
		})
		repo.EXPECT().GetEchosById(mock.Anything, echoID).Return(&priv, nil).Once()

		svc := echoService.NewEchoService(nil, nil, nil, repo, nilBus)
		_, err := svc.GetRelatedEchos(context.Background(), echoID, 6)
		require.EqualError(t, err, commonModel.NO_PERMISSION_DENIED)
	})

	t.Run("deduplicates backlinks out of tag-related results", func(t *testing.T) {
		repo := newEchoRepoMock(t)
		target := helpers.NewEcho(func(e *echoModel.Echo) {
			e.ID = echoID
			e.Tags = []echoModel.Tag{{ID: "t1", Name: "ideas"}}
		})
		back := helpers.NewEcho(func(e *echoModel.Echo) { e.ID = "e-back" })
		rel := helpers.NewEcho(func(e *echoModel.Echo) { e.ID = "e-rel" })

		repo.EXPECT().GetEchosById(mock.Anything, echoID).Return(&target, nil).Once()
		repo.EXPECT().GetBacklinkEchos(mock.Anything, echoID, echoModel.PrivateScope{}, 6).Return([]echoModel.Echo{back}, nil).Once()
		repo.EXPECT().GetRelatedEchosByTags(mock.Anything, echoID, []string{"t1"}, echoModel.PrivateScope{}, 7).Return([]echoModel.Echo{back, rel}, nil).Once()

		svc := echoService.NewEchoService(nil, nil, nil, repo, nilBus)
		got, err := svc.GetRelatedEchos(context.Background(), echoID, 6)
		require.NoError(t, err)
		require.Len(t, got.Backlinks, 1)
		assert.Equal(t, "e-back", got.Backlinks[0].ID)
		require.Len(t, got.Related, 1)
		assert.Equal(t, "e-rel", got.Related[0].ID)
	})
}
