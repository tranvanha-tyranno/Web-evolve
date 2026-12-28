import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";

export function LibraryDialog({ title, children, close, busy = false, wide = false }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={`library-modal${wide ? " picker" : ""}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="bare" aria-label="Đóng" disabled={busy} onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}

export function SearchField({ label, placeholder, value, change }) {
  return (
    <div className="lib-search">
      <Search size={19} />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </div>
  );
}

export function Filter({ label, options, value, change, empty }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
      <option value="">{empty}</option>
      {options.map((option) => {
        const [id, title] = Array.isArray(option) ? option : [option, option];
        return (
          <option key={id} value={id}>
            {title}
          </option>
        );
      })}
    </select>
  );
}
