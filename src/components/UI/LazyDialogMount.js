import React, { useEffect, useState } from 'react';

// Defers loading a React.lazy dialog chunk until first open, then keeps the
// dialog stably mounted so MUI close transitions and focus restoration run.
export default function LazyDialogMount({ active, children }) {
  const [mounted, setMounted] = useState(Boolean(active));

  useEffect(() => {
    if (active && !mounted) {
      setMounted(true);
    }
  }, [active, mounted]);

  if (!active && !mounted) return null;
  return <React.Suspense fallback={null}>{children()}</React.Suspense>;
}
