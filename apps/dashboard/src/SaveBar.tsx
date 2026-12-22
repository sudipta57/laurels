/**
 * The save button at the end of a long editor. It sticks to the bottom of the screen
 * while there are unsaved changes, so it's always in reach of the field being edited.
 */
export function SaveBar({ saved, onSave, label }: { saved: boolean; onSave: () => void; label: string }) {
  return (
    <div className={`save-bar${saved ? "" : " dirty"}`}>
      <span className="small save-state" role="status">{saved ? "All changes saved" : "Unsaved changes"}</span>
      <button className="btn" onClick={onSave} disabled={saved}>{saved ? "Saved" : label}</button>
    </div>
  );
}
