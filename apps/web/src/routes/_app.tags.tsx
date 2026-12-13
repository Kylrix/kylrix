import { createFileRoute, Link } from '@tanstack/react-router'
import { Tag } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { getCurrentSession } from '../server/session'
import { listTags } from '../server/tags'

export const Route = createFileRoute('/_app/tags')({
  loader: async () => {
    const user = await getCurrentSession()
    const tags = user ? await listTags() : []
    return { signedIn: Boolean(user), tags }
  },
  component: TagsPage,
})

function TagsPage() {
  const { signedIn, tags } = Route.useLoaderData()

  return (
    <>
      <PageHeader
        title="Tags"
        description="Everything you have tagged across ideas and goals."
      />

      {!signedIn ? (
        <EmptyState
          icon={<Tag size={22} />}
          title="Sign in to see your tags"
          description="Tags live on your ideas and goals and belong to your account."
          action={
            <Link
              to="/sign-in"
              className="rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]"
            >
              Sign in
            </Link>
          }
        />
      ) : tags.length === 0 ? (
        <EmptyState
          icon={<Tag size={22} />}
          title="No tags yet"
          description="Add tags to an idea or goal and they will collect here."
        />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <li key={tag.tag}>
              <Link
                to="/search"
                search={{ q: tag.tag }}
                className="flex items-center gap-2 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3.5 py-1.5 text-sm text-[var(--ob-text)] transition-colors hover:border-[var(--ob-border-mid)] hover:bg-[var(--ob-hover)]"
              >
                <Tag size={13} className="text-[var(--ob-text-subtle)]" />
                <span className="font-medium">{tag.tag}</span>
                <span className="rounded-full bg-[var(--ob-chip)] px-1.5 text-[11px] font-semibold text-[var(--ob-text-subtle)]">
                  {tag.total}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
