import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { reportCrash } from '../utils/crashReporter';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    reportCrash(error, { componentStack: errorInfo?.componentStack, boundary: this.props.name || 'app' });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onReset === 'function') this.props.onReset();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-[#DCE5EE] bg-white p-8 text-center">
          <span className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#DCE5EE] bg-[#F3F6F9] text-[#991B1B]">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <h2 className="text-[16px] font-semibold text-[#243B5A]">Something went wrong</h2>
          <p className="mt-1 max-w-md text-[13px] text-[#52647A]">
            An unexpected error occurred in this view. Your data is safe; try reloading this section.
          </p>
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#243B5A] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#304B69]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center rounded-md border border-[#DCE5EE] bg-white px-4 py-2 text-[13px] font-medium text-[#243B5A] hover:bg-[#F3F6F9]"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
