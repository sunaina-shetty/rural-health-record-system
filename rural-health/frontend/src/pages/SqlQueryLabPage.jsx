import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

const CATEGORIES = ['All', 'Easy', 'Medium', 'Complex', 'DBMS Features'];

export default function SqlQueryLabPage() {
  const { showToast } = useToast();
  const [queries, setQueries] = useState([]);
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState(null);
  const [results, setResults] = useState({});
  const [paramsMap, setParamsMap] = useState({});

  useEffect(() => {
    api.get('/sql-lab/queries')
      .then((res) => {
        const list = res.queries || [];
        setQueries(list);
        const defaults = {};
        list.forEach((q) => {
          if (q.default_params && q.default_params.length > 0) {
            defaults[q.id] = String(q.default_params[0]).replace(/%/g, '');
          }
        });
        setParamsMap(defaults);
      })
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  const executeQuery = async (q) => {
    setRunningId(q.id);
    try {
      const payload = { query_id: q.id };
      if (paramsMap[q.id] !== undefined) payload.param = paramsMap[q.id];
      const res = await api.post('/sql-lab/execute', payload);
      setResults((prev) => ({ ...prev, [q.id]: res }));
      showToast(`Executed '${q.name}' in ${res.execution_ms} ms`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRunningId(null);
    }
  };

  const filtered = category === 'All' ? queries : queries.filter((q) => q.category === category);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>SQL Query Lab (Live MySQL)</h1>
          <p className="page-subtitle">
            Execute real parameterized SQL queries directly on <code>rural_health_db</code>. Safe isolated test rows are used for DML &amp; transaction demos.
          </p>
        </div>
      </div>

      <div className="tabs">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`tab-btn ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="state-box">Loading SQL Query Lab catalog...</div>
      ) : (
        filtered.map((q) => {
          const res = results[q.id];
          return (
            <div className="card" key={q.id}>
              <div className="card-header">
                <div>
                  <span className="badge badge-info" style={{ marginRight: '0.5rem' }}>{q.category}</span>
                  <strong style={{ fontSize: '1.05rem' }}>{q.name}</strong>
                </div>
                <div className="btn-row">
                  {q.default_params && q.default_params.length > 0 && (
                    <input
                      value={paramsMap[q.id] ?? ''}
                      onChange={(e) => setParamsMap((p) => ({ ...p, [q.id]: e.target.value }))}
                      placeholder="Parameter"
                      style={{ width: 150, padding: '0.35rem 0.6rem', fontSize: '0.88rem' }}
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={runningId === q.id}
                    onClick={() => executeQuery(q)}
                  >
                    {runningId === q.id ? 'Executing...' : 'Execute'}
                  </button>
                </div>
              </div>

              <p className="page-subtitle">{q.explanation}</p>
              <pre className="sql-box">{q.sql}</pre>

              {res && (
                <div style={{ marginTop: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <strong>MySQL Output — {res.row_count} row(s) · {res.execution_ms} ms</strong>
                    {res.note && <span className="badge badge-success">{res.note}</span>}
                  </div>
                  {res.columns && res.columns.length > 0 && res.rows.length > 0 ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            {res.columns.map((col) => <th key={col}>{col}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {res.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {res.columns.map((col) => (
                                <td key={col}>{row[col] === null || row[col] === undefined ? <em>NULL</em> : String(row[col])}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="state-box">Query succeeded (0 rows returned).</div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

