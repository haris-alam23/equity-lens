import { Component } from 'react'
import { ErrorCard } from './StateCard'

// A rendering bug should show a message, not a blank page.
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return <ErrorCard title="Something broke on this page" message="This view could not be drawn." onRetry={() => this.setState({ failed: false })} />
    }
    return this.props.children
  }
}
