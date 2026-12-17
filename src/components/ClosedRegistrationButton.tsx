'use client';

import React from 'react';
import { SD_REGISTRATION_CLOSED_MESSAGE } from '@/lib/registration-availability';

type ClosedRegistrationButtonProps = {
  children: React.ReactNode;
  className?: string;
  onBeforeNotify?: () => void;
};

export default function ClosedRegistrationButton({
  children,
  className = '',
  onBeforeNotify,
}: ClosedRegistrationButtonProps) {
  return (
    <button
      type="button"
      aria-disabled="true"
      aria-label={`${String(children)}. Kuota sudah penuh.`}
      onClick={() => {
        onBeforeNotify?.();
        window.alert(SD_REGISTRATION_CLOSED_MESSAGE);
      }}
      className={className}
    >
      {children}
    </button>
  );
}
