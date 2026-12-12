'use client';

import { useEffect, useState } from 'react';
import CommentsSection from '@/app/(app)/app/(app)/notes/Comments';
import { getObjectCommentsStateAction } from '@/lib/actions/comments';

/**
 * Public comment surface for any shareable object. Renders nothing unless the
 * object is shared publicly and its owner has left comments enabled (the
 * default). The enabled flag is resolved server-side so clients cannot bypass
 * it by rendering the section themselves.
 */
export default function ObjectComments({
  resourceType,
  resourceId,
  decryptionKey,
  className,
}: {
  resourceType: string;
  resourceId: string;
  decryptionKey?: string;
  className?: string;
}) {
  const [state, setState] = useState<{ enabled: boolean; isPublic: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    if (!resourceId) {
      setState(null);
      return () => {
        active = false;
      };
    }
    getObjectCommentsStateAction({ resourceType, resourceId })
      .then((next) => {
        if (active) setState({ enabled: Boolean(next.enabled), isPublic: Boolean(next.isPublic) });
      })
      .catch(() => {
        if (active) setState(null);
      });
    return () => {
      active = false;
    };
  }, [resourceType, resourceId]);

  if (!state?.enabled || !state.isPublic) return null;

  return (
    <div className={className}>
      <CommentsSection resourceType={resourceType} resourceId={resourceId} decryptionKey={decryptionKey} />
    </div>
  );
}
