export default function AppreciateSection() {
  return (
    <div className="appreciate">
      <div className="appreciate-text">
        <span className="appreciate-label">Support</span>
        <span className="appreciate-title">
          如果你喜欢，<br />请我喝杯咖啡。
        </span>
        {/* TODO: 填上你自己的赞赏 / 收款链接 */}
        <button type="button" className="appreciate-coffee">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
            <path d="M3 5h9v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V5zm9 0h1.5a1.5 1.5 0 0 1 0 3H12V5zM4 13h7v1H4z" />
          </svg>
          Buy me a coffee
        </button>
      </div>
    </div>
  );
}
