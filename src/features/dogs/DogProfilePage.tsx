import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { BackLink } from '../../components/BackLink'
import { LoadMore } from '../../components/LoadMore'
import { Card, CheckIcon, Eyebrow, PageLoader, PaymentDot, primaryLinkClass, secondaryLinkClass, StageBars } from '../../components/ui'
import { formatAge } from '../../lib/format'
import { useDogSessions, usePlanStages } from '../sessions/api'
import { SessionCard } from '../sessions/SessionCard'
import { HomeworkTab } from '../homework/HomeworkTab'
import { useLocationName } from '../households/api'
import { useActiveFlags, useDogSummary } from './api'
import { DogDetails } from './DogDetails'
import { SafetyFlag } from './SafetyFlag'
import { TrainerHandoff } from './TrainerHandoff'
import { DogPhoto, useRemoveDogPhoto, useUploadDogPhoto } from './photos'

type Tab = 'sessions' | 'plan' | 'homework'

/** Summary card (F4) on top; full session history below, one box per session. */
export function DogProfilePage() {
  const { dogId = '' } = useParams()
  const { data: dog, isPending, error } = useDogSummary(dogId)
  const { data: flags } = useActiveFlags(dogId)
  const [params] = useSearchParams()
  const locationName = useLocationName()
  const [tab, setTab] = useState<Tab>(() => (['sessions', 'plan', 'homework'].includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'sessions'))

  if (isPending) return <PageLoader />
  if (error) return <p className="text-flag">{error.message}</p>

  return (
    <section className="flex flex-col gap-4 pb-20">
      <header>
        <BackLink fallback="/dogs" fallbackLabel="Dogs" />
        <div className="mt-1 flex items-start gap-4">
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <DogPhoto name={dog.name} photoPath={dog.photo_path} size="xl" />
            {!dog.archived_at && <PhotoControls dogId={dogId} photoPath={dog.photo_path} />}
          </div>
          <div className="min-w-0 pt-2">
            <h1 className="font-sans text-2xl font-bold">{dog.name}</h1>
            <p className="text-sm text-neutral-500">
              {[dog.breed, formatAge(dog.birth_date)].filter(Boolean).join(' · ')} · Owner:{' '}
              <Link to={`/households/${dog.household_id}`} className="underline">{dog.owner_name}</Link>
            </p>
            {locationName(dog.location_id) && <p className="text-sm text-neutral-500">Location: {locationName(dog.location_id)}</p>}
          </div>
        </div>
      </header>

      {dog.archived_at && (
        <p className="rounded-md bg-neutral-100 p-3 text-sm">
          This dog was removed. <Link to={`/households/${dog.household_id}`} className="underline">Restore from household</Link>
        </p>
      )}

      {flags?.map((f) => <SafetyFlag key={f.id} flag={f} readOnly={!!dog.archived_at} />)}

      <Card className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <div className="text-neutral-500">Current stage</div>
          <div className="font-medium">{dog.current_stage ?? '—'}</div>
        </div>
        <div>
          <div className="text-neutral-500">Payment</div>
          <div className="flex items-center gap-2 font-medium">
            <PaymentDot status={dog.payment_status} />
            {dog.sessions_remaining != null ? `${dog.sessions_remaining} ${dog.sessions_remaining === 1 ? 'session' : 'sessions'} left` : '—'}
          </div>
        </div>
        <div className="col-span-2">
          <div className="text-neutral-500">Goal</div>
          <div className="font-medium">{dog.goal || '—'}</div>
        </div>
      </Card>

      <TrainerHandoff
        dogId={dogId}
        last={(dog.last_sessions as { occurred_at: string; trainer?: string | null }[] | null)?.[0]}
        canBook={!dog.archived_at}
      />

      <DogDetails dogId={dogId} readOnly={!!dog.archived_at} />

      <div role="tablist" className="flex rounded-md bg-neutral-100 p-1">
        {(['sessions', 'plan', 'homework'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-10 flex-1 rounded-md text-sm font-medium capitalize ${tab === t ? 'bg-white' : 'text-neutral-500'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'sessions' && <SessionList dogId={dogId} />}
      {tab === 'plan' && <PlanSummary dogId={dogId} />}
      {tab === 'homework' && <HomeworkTab dogId={dogId} readOnly={!!dog.archived_at} />}

      {!dog.archived_at && (
        <div className="fixed inset-x-0 bottom-16 border-t border-neutral-200 bg-white p-3">
          <div className="mx-auto max-w-3xl">
            <div className="flex gap-2">
              <Link to="summary" className="flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-neutral-600">
                Summary card
              </Link>
              <Link to="log" className={`${primaryLinkClass} flex-1`}>
                Log session
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function SessionList({ dogId }: { dogId: string }) {
  const { data, isPending, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useDogSessions(dogId)

  if (isPending) return <PageLoader label="Loading sessions" />
  if (error) return <p className="text-flag">{error.message}</p>

  const sessions = data.pages.flat()
  if (sessions.length === 0) {
    return (
      <Card className="border-dashed text-center text-sm text-neutral-500">
        No sessions yet. <Link to="log" className="underline">Log the first one</Link>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-neutral-500">{sessions.length}{hasNextPage ? '+' : ''} sessions, newest first</p>
      <ul className="flex flex-col gap-3">
        {sessions.map((s) => (
          <li key={s.id}>
            <SessionCard session={s} />
          </li>
        ))}
      </ul>
      <LoadMore hasMore={!!hasNextPage} loading={isFetchingNextPage} onLoad={() => fetchNextPage()} label="Load older sessions" />
    </div>
  )
}

const statusText = { complete: 'Complete', in_progress: 'In progress', not_started: 'Up next' } as const

/**
 * Plan tab: the same look as the plan on the dog's summary card (eyebrow, "Stage x of y",
 * gold stage bars), then each stage as a step whose marker matches its bar.
 */
function PlanSummary({ dogId }: { dogId: string }) {
  const { data: stages = [], isPending } = usePlanStages(dogId)
  if (isPending) return <PageLoader label="Loading plan" />

  const idx = stages.findIndex((s) => s.status === 'in_progress')
  const done = stages.filter((s) => s.status === 'complete').length

  return (
    <div className="flex flex-col gap-3">
      {stages.length ? (
        <Card className="flex flex-col gap-4 rounded-3xl p-5">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <Eyebrow>Plan · {idx >= 0 ? stages[idx].name : done === stages.length ? 'All stages complete' : 'Not started yet'}</Eyebrow>
              <span className="shrink-0 text-xs text-neutral-500">
                {idx >= 0 ? `Stage ${idx + 1} of ${stages.length}` : `${done} of ${stages.length} done`}
              </span>
            </div>
            <StageBars stages={stages} />
          </div>

          <ol className="flex flex-col gap-1.5" aria-label="Stages">
            {stages.map((s, i) => {
              const now = s.status === 'in_progress'
              return (
                <li
                  key={s.id}
                  aria-current={now ? 'step' : undefined}
                  className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${now ? 'bg-gold-50 ring-1 ring-gold-200' : ''}`}
                >
                  <span
                    aria-hidden
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      s.status === 'complete' ? 'bg-gold-400 text-neutral-900' : now ? 'stage-now ring-2 ring-gold-400' : 'bg-neutral-100 text-neutral-500'
                    }`}
                  >
                    {s.status === 'complete' ? <CheckIcon className="size-4" /> : now ? null : i + 1}
                  </span>
                  <span className={`min-w-0 flex-1 ${now ? 'font-bold' : s.status === 'complete' ? 'text-neutral-600' : 'text-neutral-800'}`}>{s.name}</span>
                  <span className={`shrink-0 text-xs font-semibold ${now ? 'text-gold-700' : 'text-neutral-500'}`}>{statusText[s.status]}</span>
                </li>
              )
            })}
          </ol>
        </Card>
      ) : (
        <Card className="text-center text-sm text-neutral-500">No plan yet.</Card>
      )}
      <Link to="plan" className={`${secondaryLinkClass} text-sm`}>
        {stages.length ? 'Edit plan' : 'Build plan'}
      </Link>
    </div>
  )
}

/** "Add photo" / "Change · Remove" under the profile avatar. Phones offer the camera or the library. */
function PhotoControls({ dogId, photoPath }: { dogId: string; photoPath: string | null }) {
  const upload = useUploadDogPhoto(dogId, photoPath)
  const remove = useRemoveDogPhoto(dogId, photoPath)
  const busy = upload.isPending || remove.isPending
  const err = upload.error ?? remove.error
  return (
    <div className="flex flex-col items-center gap-1 text-xs">
      <div className="flex items-center gap-2">
        <label className={`cursor-pointer font-semibold text-gold-700 hover:underline ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {upload.isPending ? 'Uploading…' : photoPath ? 'Change' : 'Add photo'}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = '' // allow picking the same file again
              if (f) upload.mutate(f)
            }}
          />
        </label>
        {photoPath && (
          <button
            type="button"
            className="font-semibold text-neutral-500 hover:underline disabled:opacity-50"
            disabled={busy}
            onClick={() => confirm('Remove this photo?') && remove.mutate()}
          >
            {remove.isPending ? 'Removing…' : 'Remove'}
          </button>
        )}
      </div>
      {err && <p className="max-w-28 text-center text-flag">{err.message}</p>}
    </div>
  )
}
