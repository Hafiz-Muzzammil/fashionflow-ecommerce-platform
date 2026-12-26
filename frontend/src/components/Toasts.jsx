import { useStore } from '../context/StoreContext';

export default function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="bg-ink text-white text-sm px-4 py-3 rounded shadow-lg max-w-xs">
          {t.message}
        </div>
      ))}
    </div>
  );
}
