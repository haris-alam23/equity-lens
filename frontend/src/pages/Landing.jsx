const POINTS = [
  ['A month in one glance', 'Each stock shows its price line over a row of daily news colors. Mint is good news, coral is bad. Move across the chart to compare a day.'],
  ['The headlines behind the score', 'Pick a stock to see which headlines pushed it up or down, strongest first.'],
  // No result is stated here on purpose: the verdict has to come from the saved metrics, not from copy.
  ['Honest about the forecast', 'The model is tested against simply guessing the usual direction, and the page shows the result as it is, including when the model loses.'],
]

export default function Landing() {
  const scrollToHow = (e) => {
    e.preventDefault() // the hash is used for routing, so scroll by hand
    const how = document.getElementById('how')
    how.scrollIntoView()
    how.focus({ preventScroll: true })
  }

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <svg className="rings" viewBox="0 0 560 560" aria-hidden="true">
          <g fill="none" stroke="#E4EEEA">
            <circle cx="280" cy="280" r="270" strokeOpacity=".22" strokeWidth="1.5" />
            <circle cx="280" cy="280" r="205" strokeOpacity=".3" strokeWidth="1.5" />
            <circle cx="280" cy="280" r="140" strokeOpacity=".4" strokeWidth="1.5" />
            <circle cx="280" cy="280" r="75" strokeOpacity=".55" strokeWidth="2" />
          </g>
          <circle cx="280" cy="280" r="26" fill="#F28B7A" />
        </svg>
        <div className="hero-in">
          <h1 id="hero-title">See what the news says about your stocks.</h1>
          <p className="lede">
            EquityLens reads each headline, scores it for finance, and lines up a month of news mood beside the price.
            It also tells you plainly when its own forecast is no better than guessing.
          </p>
          <div className="cta">
            <a className="go" href="#home">Open the demo</a>
            <a className="ghost" href="#how" onClick={scrollToHow}>How it works</a>
          </div>
          <p className="cap">Headlines from Yahoo Finance and Google News, scored by FinBERT.</p>
        </div>
      </section>

      <section className="how" id="how" tabIndex={-1} aria-labelledby="how-title">
        <h2 id="how-title">What you get</h2>
        <div className="hw">
          {POINTS.map(([title, text]) => (
            <div key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
