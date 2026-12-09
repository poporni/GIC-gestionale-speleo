interface PageLoaderProps {
  text?: string;
}

export default function PageLoader({ text = 'Caricamento…' }: PageLoaderProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4">
      <img
        src="/caricamento.png"
        alt="Caricamento"
        className="w-28 h-28 object-contain animate-pulse"
      />
      <p className="text-blu-logo text-sm font-medium">{text}</p>
    </div>
  );
}
