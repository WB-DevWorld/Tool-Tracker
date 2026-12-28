import { CalendarCheck2, ClipboardList, LibraryBig } from 'lucide-react'
import type { Wording } from '../lib/publicPages'
import { Brand } from './Brand'
import './public.css'

const icons = [LibraryBig, CalendarCheck2, ClipboardList]

export function HomeHeading({ lines }: { lines: string[] }) {
  return (
    <h1>
      {lines.map((line, i) =>
        i < lines.length - 1 ? (
          <span className="tt-line" key={line}>
            {line}{' '}
          </span>
        ) : (
          <span className="tt-line tt-accent" key={line}>
            {line}
          </span>
        ),
      )}
    </h1>
  )
}

// What the welcome page says below its first screen.
export function HomeStory({ home }: { home: Wording['home'] }) {
  return (
    <>
      <div className="tt-public-guides">
        {home.jobs.map(({ title, text }, i) => {
          const Icon = icons[i % icons.length]
          return (
            <section key={title}>
              <Icon size={24} aria-hidden />
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          )
        })}
      </div>
      <section className="tt-story" data-part="steps">
        <h2 tabIndex={-1}>{home.steps.title}</h2>
        <ol>
          {home.steps.items.map(({ title, text }) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="tt-story">
        <h2>{home.questions.title}</h2>
        <dl>
          {home.questions.items.map(({ title, text }) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}

// The welcome page as part of the page itself, for visitors and search
// engines that don't run scripts. public.css hides it from everyone else, who
// see the loading outline and then the welcome page or their workspace.
export function StaticHome({ home }: { home: Wording['home'] }) {
  return (
    <main className="tt-public tt-no-scripts">
      <header className="tt-public-head">
        <Brand />
        <nav aria-label="About Tool Tracker">
          <a href="/security">Security</a>
        </nav>
      </header>
      <div className="tt-public-copy tt-public-alone">
        <HomeHeading lines={home.heading} />
        <p>{home.intro}</p>
        <p className="tt-scripts-note">To sign in or create an account, turn on JavaScript in your browser.</p>
      </div>
      <HomeStory home={home} />
      <PublicFoot />
    </main>
  )
}

export function SecurityPage({ security }: { security: Wording['security'] }) {
  return (
    <div className="tt-public">
      <header className="tt-public-head">
        <a className="tt-home-link" href="/" aria-label="Tool Tracker, home">
          <Brand />
        </a>
        <nav aria-label="About Tool Tracker">
          <a className="btn" href="/">
            Open Tool Tracker
          </a>
        </nav>
      </header>
      <main>
        <div className="tt-public-copy tt-public-alone">
          <h1>{security.heading}</h1>
          <p>{security.intro}</p>
        </div>
        <div className="tt-security">
          {security.sections.map(({ title, points }) => (
            <section key={title}>
              <h2>{title}</h2>
              <ul>
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
      <PublicFoot />
    </div>
  )
}

function PublicFoot() {
  return (
    <footer className="tt-public-foot">
      <small>Tool Tracker</small>
      <a className="text-btn" href="/">
        Home
      </a>
      <a className="text-btn" href="/security">
        Security
      </a>
    </footer>
  )
}
