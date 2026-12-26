// Copyright and third-party license notices, bundled so web and Android copies always carry them.
import notices from '../../THIRD_PARTY_NOTICES.txt?raw';
import { createModal } from './Modal';

export function openLicenses() {
  const text = document.createElement('pre');
  text.className = 'license-text';
  text.textContent = notices;
  createModal({ title: 'Licenses', content: text, size: 'large' });
}

export function initLicenses() {
  window.openLicenses = openLicenses;
}
