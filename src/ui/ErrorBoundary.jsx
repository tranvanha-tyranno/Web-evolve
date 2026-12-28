import { Component } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error("Evolve UI error:", error);
  }
  render() {
    if (this.state.error) {
      return (
        <main className="auth-shell">
          <section className="card auth-card" role="alert">
            <div className="auth-brand">
              <img src="evolve-logo.png" alt="Evolve" />
              <div>
                evolve<span>.</span>
                <small>PHYSIOTHERAPY</small>
              </div>
            </div>
            <div className="auth-error-icon">
              <TriangleAlert size={28} />
            </div>
            <h1>Đã xảy ra lỗi hiển thị</h1>
            <p className="muted">
              Vui lòng tải lại ứng dụng để tiếp tục. Dữ liệu đã lưu vẫn được giữ
              an toàn.
            </p>
            <button
              type="button"
              className="primary wide"
              onClick={() => window.location.reload()}
            >
              <RotateCw size={18} />
              Tải lại ứng dụng
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
