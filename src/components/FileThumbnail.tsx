import { useEffect, useState } from 'react';
import type { Attachment } from '../types';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { isImageAttachment, isPdfAttachment } from '../lib/files';

interface FileThumbnailProps {
  attachment: Attachment;
  fit?: 'contain' | 'cover';
  className?: string;
}

/** A visual for an attachment, shared by the list, editor, and previews. */
export function FileThumbnail({ attachment, fit = 'contain', className = '' }: FileThumbnailProps) {
  const url = useObjectUrl(attachment.blob);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [attachment.id, attachment.blob]);

  if (isImageAttachment(attachment)) {
    if (!url) {
      return (
        <span
          className={`file-thumbnail-fallback file-thumbnail-loading ${className}`}
          aria-hidden="true"
        />
      );
    }
    if (!failed) {
      return (
        <img
          src={url}
          alt=""
          className={`file-thumbnail-img file-thumbnail-img--${fit} ${className}`}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
        />
      );
    }
    return (
      <span className={`file-thumbnail-fallback ${className}`} aria-label="图片文件">
        <span className="file-thumbnail-generic">
          {attachment.fileName.split('.').pop()?.toUpperCase() || '图片'}
        </span>
      </span>
    );
  }

  if (isPdfAttachment(attachment)) {
    return (
      <span className={`file-thumbnail-fallback ${className}`} aria-label="PDF 文件">
        <span className="file-thumbnail-pdf">PDF</span>
      </span>
    );
  }

  return (
    <span className={`file-thumbnail-fallback ${className}`} aria-label="文件">
      <span className="file-thumbnail-generic">
        {attachment.fileName.split('.').pop()?.toUpperCase() || 'FILE'}
      </span>
    </span>
  );
}
