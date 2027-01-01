// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { ImageLayout } from '@/enums/enums'
import { useDraftModule } from '@/stores/editor/useDraftModule'

describe('useDraftModule multi-draft box', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  function createModule() {
    const echoToAdd = ref<App.Api.AXOXE.EchoToAdd>({
      content: '',
      private: false,
      layout: ImageLayout.WATERFALL,
    })
    const filesToAdd = ref<App.Api.AXOXE.FileToAdd[]>([])
    const websiteToAdd = ref({ title: '', site: '' })
    const videoURL = ref('')
    const musicURL = ref('')
    const githubRepo = ref('')
    const extensionToAdd = ref({ extension: '', extension_type: '' })
    const locationToAdd = ref({ latitude: null as number | null, longitude: null as number | null, placeholder: '' })
    const tweetToAdd = ref({ url: '', username: '', statusId: '' })
    const tagToAdd = ref<string[]>([])
    const isUpdateMode = ref(false)
    const clearCurrent = vi.fn(() => {
      echoToAdd.value.content = ''
      tagToAdd.value = []
    })

    const mod = useDraftModule({
      echoToAdd,
      filesToAdd,
      websiteToAdd,
      videoURL,
      musicURL,
      githubRepo,
      extensionToAdd,
      locationToAdd,
      tweetToAdd,
      tagToAdd,
      isUpdateMode,
      resetAttachments: (next) => {
        filesToAdd.value = [...next]
      },
      t: (k) => k,
    })
    return { mod, echoToAdd, tagToAdd, clearCurrent }
  }

  it('stashes, swaps, caps at 5, and deletes drafts cleanly', () => {
    const { mod, echoToAdd, tagToAdd, clearCurrent } = createModule()
    mod.initDraftLifecycle()

    for (let i = 1; i <= 6; i += 1) {
      echoToAdd.value.content = `# Draft ${i}\nbody ${i}`
      tagToAdd.value = [`tag-${i}`]
      expect(mod.stashCurrentDraft(clearCurrent)).toBe(true)
    }

    expect(mod.savedDrafts.value).toHaveLength(5)
    expect(mod.savedDrafts.value[0]?.title).toBe('Draft 6')

    // Loading a saved draft while editor has new text automatically stashes the current text.
    echoToAdd.value.content = 'Quick thought'
    const targetId = mod.savedDrafts.value[1]!.id
    expect(mod.loadSavedDraft(targetId)).toBe(true)
    expect(echoToAdd.value.content).toContain('Draft 5')
    expect(mod.savedDrafts.value[0]?.title).toBe('Quick thought')

    const toDelete = mod.savedDrafts.value[0]!.id
    mod.deleteSavedDraft(toDelete)
    expect(mod.savedDrafts.value.some((d) => d.id === toDelete)).toBe(false)

    mod.disposeDraftLifecycle()
  })
})
