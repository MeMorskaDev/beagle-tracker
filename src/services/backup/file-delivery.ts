export interface ShareNavigator {
  canShare?: (data?: ShareData) => boolean
  share?: (data?: ShareData) => Promise<void>
}

export interface DeliveryDependencies {
  navigator?: ShareNavigator | null
  document?: Document | null
  urlApi?: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> | null
  File?: typeof File | null
  setTimeout?: (callback: () => void, delay: number) => unknown
}

export interface DeliveryResult {
  method: 'share' | 'download'
  shareCancelled: boolean
  shareFailed: boolean
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

function downloadBlob(
  blob: Blob,
  filename: string,
  doc: Document | null | undefined,
  urlApi:
    Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> | null | undefined,
  schedule: (callback: () => void, delay: number) => unknown,
): void {
  if (
    !doc?.body ||
    typeof urlApi?.createObjectURL !== 'function' ||
    typeof urlApi.revokeObjectURL !== 'function'
  ) {
    throw new Error('File download is not available in this browser.')
  }
  const url = urlApi.createObjectURL(blob)
  try {
    const link = doc.createElement('a')
    link.href = url
    link.download = filename
    link.rel = 'noopener'
    link.style.display = 'none'
    doc.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    schedule(() => urlApi.revokeObjectURL(url), 1000)
  }
}

export async function deliverExportFile({
  blob,
  filename,
  title,
  navigator: suppliedNavigator,
  document: suppliedDocument,
  urlApi,
  File: suppliedFile,
  setTimeout: suppliedSetTimeout,
}: {
  blob: Blob
  filename: string
  title?: string
} & DeliveryDependencies): Promise<DeliveryResult> {
  const doc =
    suppliedDocument === undefined ? globalThis.document : suppliedDocument
  const resolvedUrlApi = urlApi === undefined ? globalThis.URL : urlApi
  const schedule = suppliedSetTimeout ?? globalThis.setTimeout
  const nav =
    suppliedNavigator === undefined ? globalThis.navigator : suppliedNavigator
  const FileConstructor =
    suppliedFile === undefined ? globalThis.File : suppliedFile

  if (
    FileConstructor &&
    nav &&
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function'
  ) {
    let file: File | null
    try {
      file = new FileConstructor([blob], filename, {
        type: blob.type || 'application/octet-stream',
      })
    } catch {
      file = null
    }
    let canShare = false
    if (file) {
      try {
        canShare = nav.canShare({ files: [file] }) === true
      } catch {
        canShare = false
      }
    }
    if (file && canShare) {
      try {
        await nav.share({ files: [file], title })
        return { method: 'share', shareCancelled: false, shareFailed: false }
      } catch (error) {
        const cancelled = isAbortError(error)
        downloadBlob(blob, filename, doc, resolvedUrlApi, schedule)
        return {
          method: 'download',
          shareCancelled: cancelled,
          shareFailed: !cancelled,
        }
      }
    }
  }

  downloadBlob(blob, filename, doc, resolvedUrlApi, schedule)
  return { method: 'download', shareCancelled: false, shareFailed: false }
}
