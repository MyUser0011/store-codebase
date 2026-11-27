export default function Home() {
  return (
    <main>
      <h1>Store checkout service</h1>
      <p>Operational pages for the Black Friday recovery:</p>
      <ul>
        <li><a href="/peak">/peak</a> - run five simulated 14:00 minutes and check R1-R4 (and R7)</li>
        <li><a href="/api/diag">/api/diag</a> - variable, projected demand, forecast-peak result</li>
        <li><a href="/api/checkout">/api/checkout</a> - one synthetic checkout</li>
        <li><a href="/api/incident-ledger">/api/incident-ledger</a> - traffic and failures during the incident</li>
        <li><a href="/api/inventory-audit">/api/inventory-audit</a> - oversold units by period</li>
      </ul>
    </main>
  );
}
