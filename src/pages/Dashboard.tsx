export function Dashboard() {
  return (
    <div className="p-10">
      <h1 className="text-2xl font-bold">Dashboard de Vouchers</h1>
      <button onClick={() => window.history.back()} className="text-primary mt-4">Voltar</button>
    </div>
  )
}