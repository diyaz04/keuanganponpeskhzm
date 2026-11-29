import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Search, Filter, Eye, Edit2, UserMinus, Loader2, X, Truck, History, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  fetchKategoriVendor, fetchPetaVendor, simpanVendorSantri, isiVendorDariRiwayat, pesanErrorVendor,
  type KategoriVendor, type PetaVendor,
} from '@/lib/vendorSantri';
import { fetchKategoriRutin, type KategoriRutin } from '@/lib/tunggakan';

interface Santri {
  id: string;
  nama: string;
  kelas_id: string;
  kelas_pengajian?: { nama: string };
  kamar: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  alamat: string;
  status: 'aktif' | 'keluar';
  jenis?: 'mukim' | 'kalong' | null;
  kategori_bebas?: string[] | null;
  tanggal_masuk: string;
  tanggal_keluar: string | null;
}

interface Kelas {
  id: string;
  nama: string;
}

const DataSantri = () => {
  const navigate = useNavigate();
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const [santri, setSantri] = useState<Santri[]>([]);

  // Vendor tetap santri
  const [kategoriVendor, setKategoriVendor] = useState<KategoriVendor[]>([]);
  const [petaVendor, setPetaVendor] = useState<PetaVendor>({});
  const [vendorError, setVendorError] = useState<string | null>(null);
  const [savingVendor, setSavingVendor] = useState<string | null>(null);
  const [mengisiVendor, setMengisiVendor] = useState(false);
  const [vendorFilter, setVendorFilter] = useState<string>('semua');
  const [kategoriRutin, setKategoriRutin] = useState<KategoriRutin[]>([]);
  const [kelas, setKelas] = useState<Kelas[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'aktif' | 'keluar'>('aktif');
  const [kelasFilter, setKelasFilter] = useState<string>('semua');
  const [jenisFilter, setJenisFilter] = useState<'semua' | 'mukim' | 'kalong'>('semua');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isKeluarModalOpen, setIsKeluarModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  
  // Form State
  const [formData, setFormData] = useState({
    nama: '',
    kelas_id: '',
    kamar: '',
    tempat_lahir: '',
    tanggal_lahir: '',
    alamat: '',
    tanggal_masuk: new Date().toISOString().split('T')[0],
    jenis: 'mukim' as 'mukim' | 'kalong',
    kategori_bebas: [] as string[]
  });
  const [tanggalKeluar, setTanggalKeluar] = useState(new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchKelas();
    muatVendor();
    fetchKategoriRutin().then(setKategoriRutin).catch(err => console.error('Error fetching kategori rutin:', err));
  }, []);

  const muatVendor = async () => {
    try {
      const kat = await fetchKategoriVendor();
      setKategoriVendor(kat);
      if (kat.length === 0) return;
      setPetaVendor(await fetchPetaVendor());
      setVendorError(null);
    } catch (err) {
      console.error('Error fetching vendor santri:', err);
      setVendorError(pesanErrorVendor(err));
    }
  };

  const handleUbahVendor = async (santriId: string, kategoriId: string, vendor: string) => {
    const key = `${santriId}|${kategoriId}`;
    setSavingVendor(key);
    try {
      await simpanVendorSantri(santriId, kategoriId, vendor);
      setPetaVendor(prev => {
        const next = { ...prev, [santriId]: { ...(prev[santriId] || {}) } };
        if (vendor) next[santriId][kategoriId] = vendor;
        else delete next[santriId][kategoriId];
        return next;
      });
    } catch (err) {
      alert('Gagal menyimpan vendor: ' + pesanErrorVendor(err));
    } finally {
      setSavingVendor(null);
    }
  };

  const handleIsiDariRiwayat = async () => {
    if (!window.confirm('Isi vendor santri yang MASIH KOSONG berdasarkan pembayaran terakhirnya?\n\nVendor yang sudah diatur tidak akan diubah. Santri yang belum pernah bayar tetap kosong.')) return;
    setMengisiVendor(true);
    try {
      const jumlah = await isiVendorDariRiwayat(kategoriVendor.map(k => k.id));
      await muatVendor();
      alert(jumlah > 0 ? `Berhasil mengisi vendor untuk ${jumlah} data santri.` : 'Tidak ada vendor kosong yang bisa diisi dari riwayat pembayaran.');
    } catch (err) {
      alert('Gagal mengisi vendor: ' + pesanErrorVendor(err));
    } finally {
      setMengisiVendor(false);
    }
  };

  const vendorUtama = kategoriVendor[0];

  const renderVendor = (s: Santri, k: KategoriVendor) => {
    const nilai = petaVendor[s.id]?.[k.id] || '';
    const key = `${s.id}|${k.id}`;
    if (!isAdmin || vendorError) {
      return <span className={nilai ? 'text-gray-700' : 'text-gray-400 italic'}>{nilai || 'Belum diatur'}</span>;
    }
    return (
      <div className="flex items-center gap-1.5">
        <select
          value={nilai}
          disabled={savingVendor !== null}
          onChange={e => handleUbahVendor(s.id, k.id, e.target.value)}
          className={`w-full max-w-[13rem] px-2 py-1.5 text-sm border rounded-lg outline-none focus:ring-2 focus:ring-khzm-green disabled:opacity-60 ${
            nilai ? 'bg-white border-gray-300 text-gray-800' : 'bg-amber-50 border-amber-300 text-amber-800'
          }`}
        >
          <option value="">— Belum diatur —</option>
          {k.vendor_list.map(v => <option key={v} value={v}>{v}</option>)}
          {nilai && !k.vendor_list.includes(nilai) && <option value={nilai}>{nilai} (tidak terdaftar)</option>}
        </select>
        {savingVendor === key && <Loader2 className="h-4 w-4 text-khzm-green animate-spin shrink-0" />}
      </div>
    );
  };

  useEffect(() => {
    fetchSantri();
  }, [statusFilter, kelasFilter]);

  const fetchKelas = async () => {
    try {
      const { data, error } = await supabase
        .from('kelas_pengajian')
        .select('id, nama')
        .eq('is_active', true);
      if (error) throw error;
      setKelas(data || []);
      if (data && data.length > 0 && !formData.kelas_id) {
        setFormData(prev => ({ ...prev, kelas_id: data[0].id }));
      }
    } catch (error) {
      console.error('Error fetching kelas:', error);
    }
  };

  const fetchSantri = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('santri')
        .select(`*, kelas_pengajian(nama)`)
        .order('nama', { ascending: true });

      if (statusFilter !== 'semua') {
        query = query.eq('status', statusFilter);
      }
      
      if (kelasFilter !== 'semua') {
        query = query.eq('kelas_id', kelasFilter);
      }

      const { data, error } = await query;
      if (error) throw error;
      
      setSantri(data || []);
    } catch (error) {
      console.error('Error fetching santri:', error);
      alert('Gagal mengambil data santri.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (s?: Santri) => {
    if (s) {
      setEditingId(s.id);
      setFormData({
        nama: s.nama,
        kelas_id: s.kelas_id,
        kamar: s.kamar || '',
        tempat_lahir: s.tempat_lahir || '',
        tanggal_lahir: s.tanggal_lahir || '',
        alamat: s.alamat || '',
        tanggal_masuk: s.tanggal_masuk || new Date().toISOString().split('T')[0],
        jenis: s.jenis === 'kalong' ? 'kalong' : 'mukim',
        kategori_bebas: Array.isArray(s.kategori_bebas) ? s.kategori_bebas : []
      });
    } else {
      setEditingId(null);
      setFormData({
        nama: '',
        kelas_id: kelas.length > 0 ? kelas[0].id : '',
        kamar: '',
        tempat_lahir: '',
        tanggal_lahir: '',
        alamat: '',
        tanggal_masuk: new Date().toISOString().split('T')[0],
        jenis: 'mukim',
        kategori_bebas: []
      });
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    
    try {
      const payload = {
        nama: formData.nama,
        kelas_id: formData.kelas_id,
        kamar: formData.kamar,
        tempat_lahir: formData.tempat_lahir,
        tanggal_lahir: formData.tanggal_lahir || null,
        alamat: formData.alamat,
        tanggal_masuk: formData.tanggal_masuk,
        // kolom jenis baru ada setelah migration 00014
        ...(kolomJenisAda ? { jenis: formData.jenis } : {}),
        ...(kolomBebasAda ? { kategori_bebas: formData.kategori_bebas } : {})
      };

      if (editingId) {
        const { error } = await supabase.from('santri').update(payload).eq('id', editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('santri').insert([{ ...payload, status: 'aktif' }]);
        if (error) throw error;
      }
      
      setIsModalOpen(false);
      fetchSantri();
    } catch (error) {
      console.error('Error saving santri:', error);
      alert('Gagal menyimpan data santri.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenKeluarModal = (id: string) => {
    setEditingId(id);
    setTanggalKeluar(new Date().toISOString().split('T')[0]);
    setIsKeluarModalOpen(true);
  };

  const handleProsesKeluar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    
    try {
      const { error } = await supabase
        .from('santri')
        .update({ 
          status: 'keluar',
          tanggal_keluar: tanggalKeluar
        })
        .eq('id', editingId);
        
      if (error) throw error;
      
      setIsKeluarModalOpen(false);
      fetchSantri();
    } catch (error) {
      console.error('Error update status keluar:', error);
      alert('Gagal mengubah status santri.');
    } finally {
      setSaving(false);
    }
  };

  // Filter local for search bar
  const kolomJenisAda = santri.some(s => 'jenis' in s);
  const kolomBebasAda = santri.some(s => 'kategori_bebas' in s);
  const namaKategori = (id: string) => kategoriRutin.find(k => k.id === id)?.nama;

  const filteredSantri = santri.filter(s => {
    if (jenisFilter !== 'semua' && (s.jenis === 'kalong' ? 'kalong' : 'mukim') !== jenisFilter) return false;
    const cocokCari =
      s.nama.toLowerCase().includes(search.toLowerCase()) ||
      (s.kamar && s.kamar.toLowerCase().includes(search.toLowerCase()));
    if (!cocokCari) return false;
    if (vendorFilter === 'semua' || !vendorUtama) return true;
    const v = petaVendor[s.id]?.[vendorUtama.id] || '';
    return vendorFilter === '__kosong__' ? !v : v === vendorFilter;
  });

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-end mb-6 gap-4">
          <div className="flex flex-wrap gap-2">
            {isAdmin && kategoriVendor.length > 0 && !vendorError && (
              <button
                onClick={handleIsiDariRiwayat}
                disabled={mengisiVendor}
                className="flex items-center justify-center bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors shadow-sm disabled:opacity-60"
                title="Isi vendor yang masih kosong dari pembayaran terakhir santri"
              >
                {mengisiVendor ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <History className="h-4 w-4 mr-2" />}
                Isi Vendor dari Riwayat Bayar
              </button>
            )}
            <button
              onClick={() => navigate('/santri/import')}
              className="flex items-center justify-center bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors shadow-sm"
            >
              Import Massal
            </button>
            <button 
              onClick={() => handleOpenModal()}
              className="flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors shadow-sm"
            >
              <Plus className="h-4 w-4 mr-2" />
              Tambah
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-6">
          <div className="p-6 border-b border-gray-100">
            <h1 className="text-2xl font-bold text-gray-900">Manajemen Data Santri</h1>
            {vendorError && (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                <p>{vendorError}</p>
              </div>
            )}
            
            {/* Toolbar: Search & Filter */}
            <div className="mt-6 flex flex-col md:flex-row gap-4">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="h-5 w-5 text-gray-400" />
                </div>
                <input 
                  type="text" 
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-khzm-green focus:border-transparent" 
                  placeholder="Cari nama atau kamar santri..."
                />
              </div>
              
              <div className="flex flex-wrap gap-4">
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    className="block w-full pl-3 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-khzm-green focus:border-khzm-green appearance-none bg-white"
                  >
                    <option value="aktif">Status: Aktif</option>
                    <option value="keluar">Status: Keluar</option>
                    <option value="semua">Semua Status</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-500">
                    <Filter className="h-4 w-4" />
                  </div>
                </div>

                <div className="relative">
                  <select 
                    value={kelasFilter}
                    onChange={(e) => setKelasFilter(e.target.value)}
                    className="block w-full pl-3 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-khzm-green focus:border-khzm-green appearance-none bg-white"
                  >
                    <option value="semua">Semua Kelas</option>
                    {kelas.map(k => (
                      <option key={k.id} value={k.id}>{k.nama}</option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-500">
                    <Filter className="h-4 w-4" />
                  </div>
                </div>

                {kolomJenisAda && (
                  <div className="relative">
                    <select
                      value={jenisFilter}
                      onChange={(e) => setJenisFilter(e.target.value as any)}
                      className="block w-full pl-3 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-khzm-green focus:border-khzm-green appearance-none bg-white"
                    >
                      <option value="semua">Semua Jenis</option>
                      <option value="mukim">Mukim</option>
                      <option value="kalong">Kalong</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-500">
                      <Filter className="h-4 w-4" />
                    </div>
                  </div>
                )}

                {vendorUtama && !vendorError && (
                  <div className="relative">
                    <select
                      value={vendorFilter}
                      onChange={(e) => setVendorFilter(e.target.value)}
                      className="block w-full pl-3 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-khzm-green focus:border-khzm-green appearance-none bg-white"
                    >
                      <option value="semua">Semua Vendor</option>
                      <option value="__kosong__">Vendor belum diatur</option>
                      {vendorUtama.vendor_list.map(v => (
                        <option key={v} value={v}>Vendor: {v}</option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-500">
                      <Truck className="h-4 w-4" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-12 flex justify-center items-center">
              <Loader2 className="h-8 w-8 text-khzm-green animate-spin" />
            </div>
          ) : filteredSantri.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              Tidak ada data santri yang cocok dengan filter pencarian.
            </div>
          ) : (
            <>
              {/* Desktop View (Table) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="p-4 font-semibold text-gray-700">Nama Santri</th>
                      <th className="p-4 font-semibold text-gray-700">Kelas</th>
                      <th className="p-4 font-semibold text-gray-700">Kamar</th>
                      {kategoriVendor.map(k => (
                        <th key={k.id} className="p-4 font-semibold text-gray-700">Vendor {k.nama}</th>
                      ))}
                      <th className="p-4 font-semibold text-gray-700">Status</th>
                      <th className="p-4 font-semibold text-gray-700 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredSantri.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 transition-colors group">
                        <td className="p-4 font-medium text-gray-900">
                        {s.nama}
                        {(s.kategori_bebas || []).map(id => namaKategori(id) && (
                          <span key={id} className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 align-middle" title="Dibebaskan dari tagihan ini">BEBAS {namaKategori(id)!.toUpperCase()}</span>
                        ))}
                        {s.jenis === 'kalong' && (
                          <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-700 align-middle" title="Santri kalong: hanya wajib bayar listrik">KALONG</span>
                        )}
                        </td>
                        <td className="p-4 text-gray-600">{s.kelas_pengajian?.nama}</td>
                        <td className="p-4 text-gray-600">{s.kamar || '-'}</td>
                        {kategoriVendor.map(k => (
                          <td key={k.id} className="p-4 text-sm">
                            {renderVendor(s, k)}
                          </td>
                        ))}
                        <td className="p-4">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${
                            s.status === 'aktif' 
                              ? 'bg-green-50 text-green-700 border-green-200' 
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}>
                            <div className={`h-1.5 w-1.5 rounded-full mr-1.5 ${s.status === 'aktif' ? 'bg-green-500' : 'bg-red-500'}`}></div>
                            {s.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex justify-end space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => navigate(`/santri/${s.id}`)}
                              className="p-2 text-gray-500 hover:text-khzm-green hover:bg-green-50 rounded-lg transition-colors"
                              title="Lihat Detail & Histori"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button 
                              onClick={() => handleOpenModal(s)}
                              className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Edit Data"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            {s.status === 'aktif' && (
                              <button 
                                onClick={() => handleOpenKeluarModal(s.id)}
                                className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title="Set Status Keluar"
                              >
                                <UserMinus className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile View (Cards) */}
              <div className="lg:hidden divide-y divide-gray-100 bg-gray-50/50">
                {filteredSantri.map((s) => (
                  <div key={s.id} className="p-5 bg-white mb-2 shadow-sm sm:rounded-lg sm:mx-4 sm:mt-2">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <h3 className="font-bold text-gray-900 text-lg leading-tight">
                        {s.nama}
                        {(s.kategori_bebas || []).map(id => namaKategori(id) && (
                          <span key={id} className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 align-middle">BEBAS {namaKategori(id)!.toUpperCase()}</span>
                        ))}
                        {s.jenis === 'kalong' && (
                          <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-700 align-middle" title="Santri kalong: hanya wajib bayar listrik">KALONG</span>
                        )}
                        </h3>
                        <p className="text-sm text-gray-500 mt-0.5">{s.kelas_pengajian?.nama}</p>
                      </div>
                      <span className={`inline-flex px-2 py-1 rounded text-[10px] font-bold ${
                        s.status === 'aktif' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {s.status.toUpperCase()}
                      </span>
                    </div>
                    
                    <div className="flex items-center text-sm text-gray-600 mb-2 bg-gray-50 p-2 rounded-md">
                      <span className="font-medium mr-2">Kamar:</span> {s.kamar || '-'}
                    </div>
                    {kategoriVendor.map(k => (
                      <div key={k.id} className="flex items-center gap-2 text-sm text-gray-600 mb-2 bg-gray-50 p-2 rounded-md">
                        <span className="font-medium shrink-0">Vendor {k.nama}:</span>
                        <div className="flex-1 min-w-0">{renderVendor(s, k)}</div>
                      </div>
                    ))}
                    <div className="mb-2" />
                    
                    <div className="flex grid grid-cols-3 gap-2 mt-2 pt-4 border-t border-gray-100">
                      <button 
                        onClick={() => navigate(`/santri/${s.id}`)}
                        className="flex flex-col items-center justify-center py-2 px-1 text-xs font-medium text-khzm-green bg-green-50 rounded-lg hover:bg-green-100 transition-colors"
                      >
                        <Eye className="h-4 w-4 mb-1" />
                        Detail
                      </button>
                      <button 
                        onClick={() => handleOpenModal(s)}
                        className="flex flex-col items-center justify-center py-2 px-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                      >
                        <Edit2 className="h-4 w-4 mb-1" />
                        Edit
                      </button>
                      {s.status === 'aktif' ? (
                        <button 
                          onClick={() => handleOpenKeluarModal(s.id)}
                          className="flex flex-col items-center justify-center py-2 px-1 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors"
                        >
                          <UserMinus className="h-4 w-4 mb-1" />
                          Keluar
                        </button>
                      ) : (
                        <div className="flex flex-col items-center justify-center py-2 px-1 text-xs font-medium text-gray-400 bg-gray-50 rounded-lg">
                          <span className="block mt-4">Keluar pd {s.tanggal_keluar}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Form Tambah/Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={() => setIsModalOpen(false)}></div>
          
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl z-10 relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center p-6 border-b border-gray-100 shrink-0">
              <h2 className="text-xl font-bold text-gray-900">
                {editingId ? 'Edit Data Santri' : 'Tambah Santri Baru'}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              <form id="santriForm" onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nama Lengkap</label>
                  <input 
                    type="text" 
                    value={formData.nama}
                    onChange={(e) => setFormData({...formData, nama: e.target.value})}
                    className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all"
                    required
                  />
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Kelas Pengajian</label>
                    <select 
                      value={formData.kelas_id}
                      onChange={(e) => setFormData({...formData, kelas_id: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all bg-white"
                      required
                    >
                      <option value="" disabled>Pilih Kelas</option>
                      {kelas.map(k => (
                        <option key={k.id} value={k.id}>{k.nama}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Kamar</label>
                    <input 
                      type="text" 
                      value={formData.kamar}
                      onChange={(e) => setFormData({...formData, kamar: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all"
                      placeholder="Misal: A-01"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Tempat Lahir</label>
                    <input 
                      type="text" 
                      value={formData.tempat_lahir}
                      onChange={(e) => setFormData({...formData, tempat_lahir: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal Lahir</label>
                    <input 
                      type="date" 
                      value={formData.tanggal_lahir}
                      onChange={(e) => setFormData({...formData, tanggal_lahir: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Alamat Asal</label>
                  <textarea 
                    value={formData.alamat}
                    onChange={(e) => setFormData({...formData, alamat: e.target.value})}
                    className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all"
                    rows={3}
                  />
                </div>

                {kolomJenisAda && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Jenis Santri</label>
                    <div className="grid grid-cols-2 gap-3">
                      {(['mukim', 'kalong'] as const).map(j => (
                        <label
                          key={j}
                          className={`flex items-start gap-2 rounded-lg border p-3 cursor-pointer transition-colors ${
                            formData.jenis === j ? 'border-khzm-green bg-green-50' : 'border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="jenis_santri"
                            checked={formData.jenis === j}
                            onChange={() => setFormData({ ...formData, jenis: j })}
                            className="mt-0.5 h-4 w-4 text-khzm-green focus:ring-khzm-green"
                          />
                          <span className="text-sm">
                            <span className="font-medium text-gray-900">{j === 'mukim' ? 'Mukim' : 'Kalong'}</span>
                            <span className="block text-xs text-gray-500">
                              {j === 'mukim' ? 'Tinggal di pesantren, semua tagihan rutin' : 'Tidak mukim, hanya wajib bayar listrik'}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {kolomBebasAda && kategoriRutin.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Dibebaskan dari Tagihan</label>
                    <p className="text-xs text-gray-500 mb-2">
                      Centang tagihan yang tidak berlaku untuk santri ini, misalnya Uang Makan jika makannya dikirim dari rumah.
                      Tagihan yang dicentang tidak dihitung sebagai tunggakan.
                    </p>
                    <div className="space-y-2">
                      {kategoriRutin.map(k => {
                        const tidakBerlakuKalong = formData.jenis === 'kalong' && k.wajib_kalong !== true;
                        const dicentang = formData.kategori_bebas.includes(k.id);
                        return (
                          <label key={k.id} className={`flex items-center gap-2 text-sm ${tidakBerlakuKalong ? 'text-gray-400' : 'text-gray-700 cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              disabled={tidakBerlakuKalong}
                              checked={dicentang || tidakBerlakuKalong}
                              onChange={(e) => setFormData({
                                ...formData,
                                kategori_bebas: e.target.checked
                                  ? [...formData.kategori_bebas, k.id]
                                  : formData.kategori_bebas.filter(id => id !== k.id),
                              })}
                              className="h-4 w-4 rounded text-khzm-green focus:ring-khzm-green"
                            />
                            <span>
                              {k.nama} <span className="text-gray-400">(Rp {Number(k.nominal_default).toLocaleString('id-ID')}/bln)</span>
                              {tidakBerlakuKalong && <span className="ml-1 text-xs">— otomatis tidak berlaku untuk kalong</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tanggal Masuk Pesantren</label>
                  <input 
                    type="date" 
                    value={formData.tanggal_masuk}
                    onChange={(e) => setFormData({...formData, tanggal_masuk: e.target.value})}
                    className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-khzm-green outline-none transition-all"
                    required
                  />
                </div>
              </form>
            </div>
            
            <div className="p-6 border-t border-gray-100 shrink-0 bg-gray-50 rounded-b-2xl flex justify-end gap-3">
              <button 
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-gray-700 font-medium hover:bg-gray-200 rounded-lg transition-colors"
              >
                Batal
              </button>
              <button 
                form="santriForm"
                type="submit"
                disabled={saving}
                className="bg-khzm-green hover:bg-green-600 text-white px-6 py-2 rounded-lg font-medium transition-colors shadow-sm disabled:opacity-70 flex items-center"
              >
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Status Keluar */}
      {isKeluarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsKeluarModalOpen(false)}></div>
          
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl z-10 relative animate-in zoom-in-95 p-6">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 mb-4">
              <UserMinus className="h-6 w-6 text-red-600" />
            </div>
            <h3 className="text-lg font-bold text-center text-gray-900 mb-2">Pindahkan Santri Keluar?</h3>
            <p className="text-sm text-center text-gray-500 mb-6">
              Status santri akan diubah menjadi "keluar". Riwayat transaksinya tidak akan terhapus dan tetap tersimpan sebagai arsip.
            </p>
            
            <form onSubmit={handleProsesKeluar}>
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2 text-center">Tanggal Keluar (Boyong)</label>
                <input 
                  type="date" 
                  value={tanggalKeluar}
                  onChange={(e) => setTanggalKeluar(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-4 py-2 focus:ring-2 focus:ring-red-500 outline-none transition-all text-center"
                  required
                />
              </div>

              <div className="flex gap-3">
                <button 
                  type="button"
                  onClick={() => setIsKeluarModalOpen(false)}
                  className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors font-medium flex items-center justify-center shadow-sm"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Proses Keluar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataSantri;
