import { describe, expect, it, vi } from 'vitest'
import { deliverExportFile } from './file-delivery'

function fakeDocument() {
  const link = {
    href: '',
    download: '',
    rel: '',
    style: { display: '' },
    click: vi.fn(),
    remove: vi.fn(),
  }
  const document = {
    body: { appendChild: vi.fn() },
    createElement: vi.fn(() => link),
  } as unknown as Document
  return { document, link }
}

class SyntheticFile {
  constructor(
    readonly parts: BlobPart[],
    readonly name: string,
    readonly options?: FilePropertyBag,
  ) {}
}

function dependencies(
  overrides: {
    canShare?: (data?: ShareData) => boolean
    share?: (data?: ShareData) => Promise<void>
  } = {},
) {
  const { document, link } = fakeDocument()
  const urlApi = {
    createObjectURL: vi.fn(() => 'blob:synthetic-export'),
    revokeObjectURL: vi.fn(),
  }
  const navigator = {
    canShare: vi.fn(overrides.canShare ?? (() => true)),
    share: vi.fn(overrides.share ?? (async () => undefined)),
  }
  return {
    document,
    link,
    urlApi,
    navigator,
    File: SyntheticFile as unknown as typeof File,
    setTimeout: (callback: () => void) => {
      callback()
      return 0
    },
  }
}

const blob = new Blob(['synthetic export'], { type: 'application/json' })

describe('export file delivery', () => {
  it('uses the Web Share API when file sharing is supported and resolved', async () => {
    const deps = dependencies()
    const result = await deliverExportFile({
      blob,
      filename: 'beagle-backup.synthetic.encrypted.json',
      title: 'Beagle encrypted backup',
      ...deps,
    })
    expect(result).toEqual({
      method: 'share',
      shareCancelled: false,
      shareFailed: false,
    })
    expect(deps.navigator.canShare).toHaveBeenCalledTimes(1)
    expect(deps.navigator.share).toHaveBeenCalledTimes(1)
    const shareData = deps.navigator.share.mock.calls[0][0] as ShareData
    expect(shareData.title).toBe('Beagle encrypted backup')
    expect(shareData.files?.[0]?.name).toBe(
      'beagle-backup.synthetic.encrypted.json',
    )
    expect(deps.document.createElement).not.toHaveBeenCalled()
    expect(deps.urlApi.createObjectURL).not.toHaveBeenCalled()
  })

  it('downloads when sharing is unsupported or file sharing is not allowed', async () => {
    const primary = dependencies({ canShare: () => false })
    const result = await deliverExportFile({
      blob,
      filename: 'beagle-backup.synthetic.plaintext.json',
      title: 'Beagle plaintext backup',
      ...primary,
    })
    expect(result).toEqual({
      method: 'download',
      shareCancelled: false,
      shareFailed: false,
    })
    expect(primary.navigator.share).not.toHaveBeenCalled()
    expect(primary.link.download).toBe('beagle-backup.synthetic.plaintext.json')
    expect(primary.link.href).toBe('blob:synthetic-export')
    expect(primary.link.click).toHaveBeenCalledTimes(1)
    expect(primary.link.remove).toHaveBeenCalledTimes(1)
    expect(primary.urlApi.revokeObjectURL).toHaveBeenCalledWith(
      'blob:synthetic-export',
    )

    const unsupported = dependencies()
    const fallback = await deliverExportFile({
      blob,
      filename: 'beagle-monthly.synthetic.csv',
      ...unsupported,
      navigator: null,
    })
    expect(fallback.method).toBe('download')
    expect(unsupported.link.download).toBe('beagle-monthly.synthetic.csv')
  })

  it('falls back to download after a cancelled share without claiming success', async () => {
    const deps = dependencies({
      share: async () => {
        throw Object.assign(new Error('Share cancelled'), {
          name: 'AbortError',
        })
      },
    })
    const result = await deliverExportFile({
      blob,
      filename: 'beagle-monthly.synthetic.png',
      title: 'Beagle monthly calendar snapshot',
      ...deps,
    })
    expect(result).toEqual({
      method: 'download',
      shareCancelled: true,
      shareFailed: false,
    })
    expect(deps.link.click).toHaveBeenCalledTimes(1)
  })

  it('falls back to download after a share failure and reports no share success', async () => {
    const deps = dependencies({
      share: async () => {
        throw Object.assign(new Error('Share failed'), {
          name: 'NotAllowedError',
        })
      },
    })
    const result = await deliverExportFile({
      blob,
      filename: 'beagle-backup.synthetic.encrypted.json',
      ...deps,
    })
    expect(result).toEqual({
      method: 'download',
      shareCancelled: false,
      shareFailed: true,
    })
    expect(deps.link.click).toHaveBeenCalledTimes(1)
  })

  it('throws if the download fallback is unavailable', async () => {
    await expect(
      deliverExportFile({
        blob,
        filename: 'beagle-backup.synthetic.json',
        navigator: null,
        document: null,
        urlApi: null,
        File: null,
      }),
    ).rejects.toThrow('not available')
  })
})
