// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

package repository

import (
	"context"
	"testing"

	commonModel "github.com/lin-snow/ech0/internal/model/common"
	echoModel "github.com/lin-snow/ech0/internal/model/echo"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEchoRepository_QueryEchos_TagMatchAllAndTagSearch(t *testing.T) {
	repo, db := newEchoRepo(t)
	seedEcho(t, db, "e1", "reading notes", false, 100)
	seedEcho(t, db, "e2", "daily journal", false, 200)
	seedEcho(t, db, "e3", "book summary", false, 300)

	seedTag(t, db, "t-book", "reading")
	seedTag(t, db, "t-2026", "2026")
	linkTag(t, db, "e1", "t-book")
	linkTag(t, db, "e2", "t-2026")
	linkTag(t, db, "e3", "t-book")
	linkTag(t, db, "e3", "t-2026")

	t.Run("tagMatch=all requires every selected tag", func(t *testing.T) {
		echos, total, err := repo.QueryEchos(commonModel.EchoQueryDto{
			Page:     1,
			PageSize: 10,
			TagIDs:   []string{"t-book", "t-2026"},
			TagMatch: "all",
		}, echoModel.PrivateScope{})
		require.NoError(t, err)
		assert.Equal(t, int64(1), total)
		assert.Equal(t, []string{"e3"}, echoIDs(echos))
	})

	t.Run("search also matches tag names", func(t *testing.T) {
		echos, total, err := repo.QueryEchos(commonModel.EchoQueryDto{
			Page:     1,
			PageSize: 10,
			Search:   "2026",
		}, echoModel.PrivateScope{})
		require.NoError(t, err)
		assert.Equal(t, int64(2), total)
		assert.Equal(t, []string{"e3", "e2"}, echoIDs(echos))
	})
}

func TestEchoRepository_BacklinksAndRelatedByTags(t *testing.T) {
	repo, db := newEchoRepo(t)
	seedEcho(t, db, "target", "root thought", false, 100)
	seedEcho(t, db, "ref-public", "follow up on [[echo:target|root thought]]", false, 200)
	seedEcho(t, db, "ref-private", "private follow up /echo/target", true, 300)
	seedEcho(t, db, "rel-two", "shares two tags", false, 150)
	seedEcho(t, db, "rel-one", "shares one tag", false, 250)

	seedTag(t, db, "t1", "design")
	seedTag(t, db, "t2", "notes")
	linkTag(t, db, "target", "t1")
	linkTag(t, db, "target", "t2")
	linkTag(t, db, "rel-two", "t1")
	linkTag(t, db, "rel-two", "t2")
	linkTag(t, db, "rel-one", "t1")

	ctx := context.Background()

	pubBacklinks, err := repo.GetBacklinkEchos(ctx, "target", echoModel.PrivateScope{}, 6)
	require.NoError(t, err)
	assert.Equal(t, []string{"ref-public"}, echoIDs(pubBacklinks))

	authBacklinks, err := repo.GetBacklinkEchos(ctx, "target", echoModel.PrivateScope{Authenticated: true}, 6)
	require.NoError(t, err)
	assert.Equal(t, []string{"ref-private", "ref-public"}, echoIDs(authBacklinks))

	related, err := repo.GetRelatedEchosByTags(ctx, "target", []string{"t1", "t2"}, echoModel.PrivateScope{}, 6)
	require.NoError(t, err)
	assert.Equal(t, []string{"rel-two", "rel-one"}, echoIDs(related))
}
