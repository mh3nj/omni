import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true, error: _error };
  }

  componentDidCatch(_error: Error, errorInfo: ErrorInfo) {
    console.error('Omni Error Boundary caught:', _error, errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 text-center border">
          <div className="text-red-500 mb-2">
            <i className="fas fa-exclamation-triangle text-2xl"></i>
          </div>
          <h3 className="font-medium text-gray-900 dark:text-gray-100">Something went wrong</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
            The tracker encountered an error and was safely reset.
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: undefined })}
            className="mt-4 px-4 py-2 bg-gray-800 text-white rounded-lg text-sm hover:bg-gray-700"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
