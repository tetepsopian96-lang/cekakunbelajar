import { useState } from 'react';
import { FileSpreadsheet, Inbox, Users } from 'lucide-react';
import { ExcelImportTab } from './admin/ExcelImportTab';
import { StudentsManagerTab } from './admin/StudentsManagerTab';
import { IssueReportsTab } from './admin/IssueReportsTab';

type AdminTab = 'import' | 'students' | 'reports';

interface AdminDashboardViewProps {
  adminEmail: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AdminDashboardView({ adminEmail, onNotify }: AdminDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('import');
  const [studentsRefreshToken, setStudentsRefreshToken] = useState(0);
  const [editStudentNisn, setEditStudentNisn] = useState<string | null>(null);
  const [pendingReportsCount, setPendingReportsCount] = useState<number>(0);

  function handleFixStudent(nisn: string) {
    setEditStudentNisn(nisn);
    setActiveTab('students');
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 animate-fade-in">
      {/* Top context row */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Admin Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Masuk sebagai <span className="font-medium text-slate-900">{adminEmail}</span> · Sesi
            hanya disimpan di RAM
          </p>
        </div>

        {/* 3 Main Tabs */}
        <div
          role="tablist"
          aria-label="Menu Admin"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'import'}
            onClick={() => setActiveTab('import')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
              activeTab === 'import'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Impor Excel</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'students'}
            onClick={() => setActiveTab('students')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
              activeTab === 'students'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Data Siswa</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reports'}
            onClick={() => setActiveTab('reports')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
              activeTab === 'reports'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Inbox className="h-4 w-4" aria-hidden="true" />
            <span>
              Laporan{pendingReportsCount > 0 ? ` (${pendingReportsCount})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="mt-6">
        {activeTab === 'import' && (
          <ExcelImportTab
            allowSync
            onSynced={() => setStudentsRefreshToken((t) => t + 1)}
            onNotify={onNotify}
          />
        )}
        {activeTab === 'students' && (
          <StudentsManagerTab
            refreshToken={studentsRefreshToken}
            editStudentByNisn={editStudentNisn}
            onClearEditRequest={() => setEditStudentNisn(null)}
            onNotify={onNotify}
          />
        )}
        {activeTab === 'reports' && (
          <IssueReportsTab
            onFixStudent={handleFixStudent}
            onPendingCountChange={setPendingReportsCount}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
}
