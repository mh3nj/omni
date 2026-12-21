// Stylized front-facing human silhouette built from soft primitive shapes.
// Deliberately abstract/gender-neutral — a wayfinding figure, not a medical
// illustration. Colors come entirely from CSS vars so it themes for free.

export default function BodySilhouette({ gradId }: { gradId: string }) {
  return (
    <g fill={`url(#${gradId})`}>
      {/* arms (drawn first, sit behind torso) */}
      <rect x="78" y="128" width="32" height="330" rx="16" transform="rotate(-10 94 138)" />
      <rect x="190" y="128" width="32" height="330" rx="16" transform="rotate(10 206 138)" />
      <ellipse cx="94" cy="466" rx="17" ry="21" transform="rotate(-10 94 138)" />
      <ellipse cx="206" cy="466" rx="17" ry="21" transform="rotate(10 206 138)" />

      {/* legs */}
      <rect x="102" y="334" width="40" height="326" rx="19" />
      <rect x="158" y="334" width="40" height="326" rx="19" />
      <ellipse cx="122" cy="654" rx="23" ry="13" />
      <ellipse cx="178" cy="654" rx="23" ry="13" />

      {/* torso */}
      <path
        d="M100,130 C100,117 113,109 132,107 L168,107 C187,109 200,117 200,130
           L203,172 C206,205 199,238 190,262 C198,282 200,302 194,320
           C185,331 166,338 150,338 C134,338 115,331 106,320
           C100,302 102,282 110,262 C101,238 94,205 97,172 Z"
      />

      {/* neck */}
      <rect x="134" y="94" width="32" height="26" rx="8" />

      {/* head */}
      <ellipse cx="150" cy="62" rx="30" ry="36" />
    </g>
  );
}
