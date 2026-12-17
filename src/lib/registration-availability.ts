export const SD_REGISTRATION_CLOSED_MESSAGE =
  'Pendaftaran jenjang SDIT sementara ditutup karena kuota sudah penuh.';

export function isRegistrationClosed(jenjang: string) {
  return jenjang.toLowerCase() === 'sd';
}
