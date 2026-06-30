import { useState } from "react";

export default function LikeButton({
  count,
  onLike,
}: {
  count: number;
  onLike: () => void;
}) {
  const [pop, setPop] = useState(0);

  return (
    <button
      type="button"
      className="album-like"
      onClick={() => {
        onLike();
        setPop((n) => n + 1);
      }}
      aria-label="喜欢这个图集"
    >
      <svg
        key={pop}
        className={pop ? "popping" : ""}
        width="16"
        height="16"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          d="M12 21s-7.5-4.6-10-9.2C.7 9.1 1.6 5.6 4.7 4.5c2-.7 4 .1 5.1 1.8l.2.3.2-.3c1.1-1.7 3.1-2.5 5.1-1.8 3.1 1.1 4 4.6 2.7 7.3C19.5 16.4 12 21 12 21z"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      <span className="album-like-count">{count}</span>
    </button>
  );
}
