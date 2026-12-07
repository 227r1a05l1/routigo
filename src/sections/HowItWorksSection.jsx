import { CalendarDays, CarFront, UsersRound } from 'lucide-react'

const steps = [
  {
    icon: UsersRound,
    title: 'Find your people',
    description: 'Connect with office commuters travelling along a similar route.',
  },
  {
    icon: CalendarDays,
    title: 'Plan your ride',
    description: 'Choose a commute that fits your workday and preferred schedule.',
  },
  {
    icon: CarFront,
    title: 'Share the journey',
    description: 'Coordinate your ride and make the trip to work a little easier.',
  },
]

function HowItWorksSection() {
  return (
    <section className="section" id="how-it-works">
      <div className="page-container">
        <div className="section-heading">
          <p className="eyebrow">Simple by design</p>
          <h2>A better commute in three steps</h2>
          <p>Getting to work together should be the easy part of your day.</p>
        </div>
        <div className="steps-grid">
          {steps.map(({ description, icon: Icon, title }, index) => (
            <article className="step-card" key={title}>
              <span className="step-number">0{index + 1}</span>
              <span className="step-icon"><Icon aria-hidden="true" size={21} /></span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export default HowItWorksSection
