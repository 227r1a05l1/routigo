import { Banknote, Clock3, Leaf, MessageCircle } from 'lucide-react'

const benefits = [
  {
    icon: Banknote,
    title: 'Share the cost',
    description: 'Make regular trips more affordable by sharing the ride.',
  },
  {
    icon: Clock3,
    title: 'Make time count',
    description: 'Spend your commute with people who are headed your way.',
  },
  {
    icon: Leaf,
    title: 'Travel lighter',
    description: 'Fewer solo trips can mean fewer cars on the road.',
  },
  {
    icon: MessageCircle,
    title: 'Commute together',
    description: 'Build a familiar, friendly routine with fellow professionals.',
  },
]

function BenefitsSection() {
  return (
    <section className="section benefits-section" id="benefits">
      <div className="page-container">
        <div className="section-heading">
          <p className="eyebrow">Good journeys, shared</p>
          <h2>More than just a ride to work</h2>
          <p>Small changes to your daily trip can make a meaningful difference.</p>
        </div>
        <div className="benefits-grid">
          {benefits.map(({ description, icon: Icon, title }) => (
            <article className="benefit-card" key={title}>
              <span className="benefit-icon"><Icon aria-hidden="true" size={19} /></span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
        <div className="closing-banner">
          <div>
            <h3>Your next commute could be better.</h3>
            <p>Discover a smarter way to travel to work, together.</p>
          </div>
          <a className="button" href="#how-it-works">
            See how it works
          </a>
        </div>
      </div>
    </section>
  )
}

export default BenefitsSection
