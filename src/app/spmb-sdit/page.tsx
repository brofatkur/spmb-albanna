import React from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { ArrowLeft, CircleAlert, MessageCircle } from 'lucide-react';

export const metadata = {
  title: 'SPMB SDIT - Sekolah Albanna',
  description: 'Pendaftaran Murid Baru SDIT Albanna',
};

export default function SPMBSditPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <Navbar />
      <main className="max-w-2xl mx-auto w-full px-4 py-12 md:py-20 flex-1">
        <section className="rounded-3xl border border-amber-200 bg-white p-7 md:p-10 text-center shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <CircleAlert className="h-8 w-8" aria-hidden="true" />
          </div>
          <p className="mt-6 text-xs font-extrabold uppercase tracking-[0.18em] text-amber-700">Informasi Pendaftaran SDIT</p>
          <h1 className="mt-2 text-2xl md:text-3xl font-black text-slate-900">Kuota Pendaftaran SDIT Sudah Penuh</h1>
          <p className="mt-4 text-sm md:text-base leading-relaxed text-slate-600">
            Pendaftaran jenjang SDIT Albanna sementara ditutup karena seluruh kuota telah terpenuhi. Pendaftaran PAUD, SMP, dan SMA tetap dibuka seperti biasa.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
            <Link href="/#jenjang-section" className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-emerald-800">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Lihat Jenjang Lain
            </Link>
            <a href="https://wa.me/62818418444?text=Assalamu%27alaikum%2C%20saya%20ingin%20bertanya%20tentang%20kuota%20SPMB%20SDIT%20Albanna." target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> Hubungi Panitia
            </a>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
