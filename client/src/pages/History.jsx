import React, { useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { AppContext } from '../context/AppContext';

const History = () => {
  const { token, backendUrl } = useContext(AppContext);
  const [images, setImages] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async (targetPage) => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(`${backendUrl}/api/image/history`, {
        params: { page: targetPage, limit: 12 },
        headers: { Authorization: `Bearer ${token}` }
      });
      setImages(response.data.images || []);
      setPage(response.data.page || targetPage);
      setPages(Math.max(1, response.data.pages || 1));
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your image history.');
    } finally {
      setLoading(false);
    }
  }, [backendUrl, token]);

  useEffect(() => { loadHistory(1); }, [loadHistory]);

  return (
    <main className="max-w-6xl mx-auto pt-24 pb-12">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">Your image history</h1>
          <p className="text-gray-500 mt-1">Images you have generated with Picturize.</p>
        </div>
        <button onClick={() => loadHistory(page)} className="px-4 py-2 rounded bg-blue-600 text-white">Refresh</button>
      </div>
      {loading && <p className="text-gray-600">Loading images…</p>}
      {!loading && error && <p role="alert" className="text-red-600">{error}</p>}
      {!loading && !error && images.length === 0 && <p className="text-gray-600">You have not generated any images yet.</p>}
      {!loading && !error && images.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {images.map((item) => (
            <article key={item._id} className="bg-white rounded-xl shadow overflow-hidden">
              <a href={item.imageUrl} target="_blank" rel="noreferrer">
                <img src={item.imageUrl} alt={item.prompt} loading="lazy" className="w-full aspect-square object-cover" />
              </a>
              <div className="p-4">
                <p className="text-sm text-gray-700 break-words">{item.prompt}</p>
                <p className="text-xs text-gray-400 mt-2">{new Date(item.createdAt).toLocaleString()}</p>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="flex items-center justify-center gap-4 mt-8">
        <button disabled={loading || page <= 1} onClick={() => loadHistory(page - 1)} className="px-4 py-2 border rounded disabled:opacity-40">Previous</button>
        <span className="text-sm text-gray-600">Page {page} of {pages}</span>
        <button disabled={loading || page >= pages} onClick={() => loadHistory(page + 1)} className="px-4 py-2 border rounded disabled:opacity-40">Next</button>
      </div>
    </main>
  );
};

export default History;
