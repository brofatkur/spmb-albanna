import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import {
  createGoogleSheetRegistration,
  insertInsForgeRecord,
  syncGoogleDriveRegistrationPdf,
} from '@/lib/insforge';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { validateUploadFile } from '@/lib/upload';
import { getRequiredDocumentFields } from '@/lib/required-documents';
import { createInternalResourceToken } from '@/lib/admin-session';
import { isRegistrationClosed, SD_REGISTRATION_CLOSED_MESSAGE } from '@/lib/registration-availability';

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let jenjang = '';
    let submissionId = '';
    let multipartFormData: FormData | null = null;
    const dataObj: Record<string, string | string[]> = {};
    const filePaths: Record<string, string> = {};

    if (contentType.includes('application/json')) {
      const payload = (await req.json()) as {
        jenjang?: unknown;
        submissionId?: unknown;
        formData?: unknown;
        filePaths?: unknown;
      };
      jenjang = typeof payload.jenjang === 'string' ? payload.jenjang.toLowerCase() : '';
      submissionId = typeof payload.submissionId === 'string' ? payload.submissionId.trim() : '';

      if (payload.formData && typeof payload.formData === 'object' && !Array.isArray(payload.formData)) {
        for (const [key, value] of Object.entries(payload.formData)) {
          if (typeof value === 'string') dataObj[key] = value;
          if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
            dataObj[key] = value as string[];
          }
        }
      }

      if (payload.filePaths && typeof payload.filePaths === 'object' && !Array.isArray(payload.filePaths)) {
        for (const [key, value] of Object.entries(payload.filePaths)) {
          if (typeof value !== 'string') continue;
          filePaths[key] = value;
          dataObj[key] = value;
        }
      }
    } else {
      multipartFormData = await req.formData();
      jenjang = String(multipartFormData.get('jenjang') || '').toLowerCase();
      submissionId = String(multipartFormData.get('submissionId') || '').trim();
    }

    if (!jenjang || !['paud', 'sd', 'smp', 'sma'].includes(jenjang)) {
      return NextResponse.json(
        { success: false, message: 'Jenjang pendidikan tidak valid.' },
        { status: 400 }
      );
    }

    if (isRegistrationClosed(jenjang)) {
      return NextResponse.json(
        { success: false, message: SD_REGISTRATION_CLOSED_MESSAGE },
        { status: 409 }
      );
    }

    if (submissionId && !/^[a-zA-Z0-9_-]{16,128}$/.test(submissionId)) {
      return NextResponse.json(
        { success: false, message: 'Identitas pengiriman tidak valid. Muat ulang formulir lalu coba kembali.' },
        { status: 400 }
      );
    }

    if (submissionId) {
      const existing = db.prepare(`
        SELECT nomor_pendaftaran, nama_lengkap, jenjang
        FROM registrations
        WHERE submission_id = ?
        LIMIT 1
      `).get(submissionId) as {
        nomor_pendaftaran: string;
        nama_lengkap: string;
        jenjang: string;
      } | undefined;

      if (existing) {
        return NextResponse.json({
          success: true,
          duplicate: true,
          nomor_pendaftaran: existing.nomor_pendaftaran,
          nama_lengkap: existing.nama_lengkap,
          jenjang: existing.jenjang.toUpperCase(),
          message: 'Pendaftaran ini sudah tersimpan sebelumnya.',
        });
      }
      dataObj.client_submission_id = submissionId;
    }

    const uploadDir = path.join(process.cwd(), 'public', 'uploads', jenjang);
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    if (multipartFormData) {
      for (const [key, value] of multipartFormData.entries()) {
        if (value instanceof File) {
          if (value.size > 0 && value.name) {
            const validationError = validateUploadFile(value);
            if (validationError) {
              return NextResponse.json(
                { success: false, message: `${value.name}: ${validationError}` },
                { status: 400 }
              );
            }

            const timestamp = Date.now();
            const cleanName = value.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const fileName = `${timestamp}_${randomUUID()}_${cleanName}`;
            const filePath = path.join(uploadDir, fileName);

            const bytes = await value.arrayBuffer();
            const buffer = Buffer.from(bytes);
            fs.writeFileSync(filePath, buffer);

            const publicUrl = `/uploads/${jenjang}/${fileName}`;
            filePaths[key] = publicUrl;
            dataObj[key] = publicUrl;
          }
        } else {
          if (key.endsWith('[]')) {
            const cleanKey = key.slice(0, -2);
            const existing = dataObj[cleanKey];
            dataObj[cleanKey] = Array.isArray(existing) ? [...existing, value] : [value];
          } else {
            dataObj[key] = value;
          }
        }
      }
    } else {
      const allowedPath = new RegExp(`^/uploads/${jenjang}/[a-zA-Z0-9._-]+$`);
      for (const [key, publicUrl] of Object.entries(filePaths)) {
        const filePath = path.join(process.cwd(), 'public', publicUrl);
        if (!allowedPath.test(publicUrl) || !fs.existsSync(filePath)) {
          return NextResponse.json(
            { success: false, message: `Lampiran ${key} tidak ditemukan. Silakan pilih ulang berkas.` },
            { status: 400 }
          );
        }
      }
    }

    const missingRequiredDocuments = getRequiredDocumentFields(jenjang).filter(
      (document) => !filePaths[document.name]
    );
    if (missingRequiredDocuments.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `${missingRequiredDocuments.map((document) => document.label).join(' dan ')} wajib diunggah.`,
        },
        { status: 400 }
      );
    }

    const firstText = (...values: Array<string | string[] | null | undefined>) => {
      for (const value of values) {
        if (typeof value === 'string' && value.trim()) return value;
      }
      return null;
    };

    // Extract core fields based on jenjang naming conventions
    const namaLengkap = firstText(
      dataObj[`nama_lengkap_${jenjang}`],
      dataObj['nama_lengkap'],
      dataObj['nama_siswa'],
      dataObj['nama_calon_siswa']
    ) || 'Calon Murid';

    const namaPanggilan = firstText(dataObj[`nama_panggilan_${jenjang}`], dataObj['nama_panggilan']);

    const nisn = firstText(dataObj[`nisn_${jenjang}`], dataObj['nisn']);

    const nik = firstText(dataObj[`nik_${jenjang}`], dataObj['nik']);

    const jenisKelamin = firstText(dataObj[`jenis_kelamin_${jenjang}`], dataObj['jenis_kelamin']);

    const sekolahAsal = firstText(
      dataObj[`sekolah_asal_${jenjang}`],
      dataObj['sekolah_asal'],
      dataObj['nama_sekolah_asal']
    );

    const alamatDomisili = firstText(
      dataObj[`alamat_tempat_tinggal_${jenjang}`],
      dataObj[`alamat_domisili_${jenjang}`],
      dataObj['alamat_tempat_tinggal'],
      dataObj['alamat_domisili'],
      dataObj['alamat']
    );

    const namaAyah = firstText(dataObj[`nama_ayah_${jenjang}`], dataObj['nama_ayah']);

    const handphoneAyah = firstText(
      dataObj[`handphone_ayah_${jenjang}`],
      dataObj[`no_handphone_ayah_${jenjang}`],
      dataObj['handphone_ayah']
    );

    const namaIbu = firstText(dataObj[`nama_ibu_${jenjang}`], dataObj['nama_ibu']);

    const handphoneIbu = firstText(
      dataObj[`handphone_ibu_${jenjang}`],
      dataObj[`no_handphone_ibu_${jenjang}`],
      dataObj['handphone_ibu']
    );

    const noHandphone = firstText(
      dataObj[`no_handphone_${jenjang}`],
      handphoneAyah,
      handphoneIbu,
      dataObj['no_handphone']
    );

    const email = firstText(dataObj[`email_${jenjang}`], dataObj['email']);

    // Keep the existing global registration sequence in Google Sheets as the
    // single source of truth while the old Elementor form is still active.
    // The current counter is shared across PAUD, SD, SMP, and SMA.
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
    const sheetPayload = Object.fromEntries(
      Object.entries(dataObj).map(([key, value]) => {
        if (typeof value === 'string' && value.startsWith('/uploads/')) {
          const privateUrl = new URL(value, appUrl);
          privateUrl.searchParams.set('access', createInternalResourceToken(value));
          return [key, privateUrl.toString()];
        }
        return [key, value];
      })
    );

    const sheetResult = await createGoogleSheetRegistration({
      ...sheetPayload,
      jenjang: jenjang.toUpperCase(),
      nama_lengkap: String(namaLengkap),
      nama_sekolah_asal: sekolahAsal || '-',
      nisn: nisn || '-',
      alamat_domisili: alamatDomisili || '-',
      nama_ayah: namaAyah || '-',
      handphone_ayah: handphoneAyah || '-',
      nama_ibu: namaIbu || '-',
      handphone_ibu: handphoneIbu || '-',
      status: 'Menunggu Verifikasi',
      created_at: new Date().toISOString(),
    });

    if (!sheetResult.success) {
      Object.values(filePaths).forEach((publicUrl) => {
        const uploadedFile = path.join(process.cwd(), 'public', publicUrl);
        if (fs.existsSync(uploadedFile)) fs.unlinkSync(uploadedFile);
      });

      return NextResponse.json(
        {
          success: false,
          message: 'Nomor pendaftaran belum dapat dibuat. Silakan coba kembali beberapa saat lagi.',
        },
        { status: sheetResult.configured ? 502 : 503 }
      );
    }

    const nomorPendaftaran = sheetResult.nomor_pendaftaran;

    // 1. Save to local SQLite
    const stmt = db.prepare(`
      INSERT INTO registrations (
        submission_id,
        nomor_pendaftaran,
        jenjang,
        nama_lengkap,
        nisn,
        nik,
        jenis_kelamin,
        nama_ayah,
        no_handphone,
        email,
        form_data,
        file_paths,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu Verifikasi')
    `);

    stmt.run(
      submissionId || null,
      nomorPendaftaran,
      jenjang,
      String(namaLengkap),
      nisn ? String(nisn) : null,
      nik ? String(nik) : null,
      jenisKelamin ? String(jenisKelamin) : null,
      namaAyah ? String(namaAyah) : null,
      noHandphone ? String(noHandphone) : null,
      email ? String(email) : null,
      JSON.stringify(dataObj),
      JSON.stringify(filePaths)
    );

    // 2. Save to InsForge self-hosted PostgreSQL database
    const insforgePayload = {
      nomor_pendaftaran: nomorPendaftaran,
      jenjang: jenjang.toUpperCase(),
      nama_lengkap: String(namaLengkap),
      nama_panggilan: namaPanggilan ? String(namaPanggilan) : null,
      nisn: nisn ? String(nisn) : null,
      nik: nik ? String(nik) : null,
      jenis_kelamin: jenisKelamin ? String(jenisKelamin) : null,
      sekolah_asal: sekolahAsal ? String(sekolahAsal) : null,
      alamat_domisili: alamatDomisili ? String(alamatDomisili) : null,
      nama_ayah: namaAyah ? String(namaAyah) : null,
      handphone_ayah: handphoneAyah ? String(handphoneAyah) : null,
      nama_ibu: namaIbu ? String(namaIbu) : null,
      handphone_ibu: handphoneIbu ? String(handphoneIbu) : null,
      no_handphone: noHandphone ? String(noHandphone) : null,
      email: email ? String(email) : null,
      status: 'Menunggu Verifikasi',
      catatan: '',
      form_data: dataObj,
      file_paths: filePaths,
    };

    // Complete the InsForge write before returning the registration result so
    // the record is available to the operational database immediately.
    const insforgeResult = await insertInsForgeRecord(insforgePayload);
    if (!insforgeResult.success) {
      console.error('Failed to sync to InsForge:', insforgeResult.error);
    }

    // The Apps Script webhook has already copied uploaded attachments to the
    // student's Drive folder. After the local record exists, ask it to fetch
    // and store the generated registration receipt in the same folder.
    const pdfResource = `/api/registrations/${encodeURIComponent(nomorPendaftaran)}/pdf`;
    const privatePdfUrl = new URL(pdfResource, appUrl);
    privatePdfUrl.searchParams.set('access', createInternalResourceToken(pdfResource));

    void syncGoogleDriveRegistrationPdf({
      nomor_pendaftaran: nomorPendaftaran,
      jenjang: jenjang.toUpperCase(),
      nama_lengkap: String(namaLengkap),
      pdf_url: privatePdfUrl.toString(),
    }).then((pdfSyncResult) => {
      if (!pdfSyncResult.success) {
        console.error('Failed to sync registration PDF to Google Drive:', pdfSyncResult);
      }
    }).catch((error) => {
      console.error('Failed to sync registration PDF to Google Drive:', error);
    });

    return NextResponse.json({
      success: true,
      nomor_pendaftaran: nomorPendaftaran,
      nama_lengkap: namaLengkap,
      jenjang: jenjang.toUpperCase(),
      message: 'Pendaftaran berhasil dikirim!',
    });
  } catch (error: unknown) {
    console.error('Error during registration submission:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        success: false,
        message: message.includes('FormData')
          ? 'Unggahan tidak lengkap atau koneksi terputus. Isian tetap tersimpan; silakan coba kirim kembali.'
          : 'Terjadi kesalahan sistem saat menyimpan pendaftaran: ' + message,
      },
      { status: 500 }
    );
  }
}
