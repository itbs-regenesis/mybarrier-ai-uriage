'use client';

import { Component, type ReactNode } from 'react';
import { reportClientError } from '@/lib/clientErrors';

/**
 * Keeps one result section's fault inside that section (D112): the section is left out and the error is
 * reported, while the profile, the routine, and the products still show. Without it, a fault in one
 * section (for example the photo overlay on one browser) takes the whole result down.
 */
export class SectionBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    reportClientError('render', error, `section:${this.props.name}`);
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
