'use client';

import { useEffect, useMemo } from 'react';
import { ExtendedLocationData } from '@/types';
import { useNoticeDetailQueries, useNoticesQuery } from '@/hooks/queries/useNoticesQuery';
import { usePublicHousingStore } from '@/stores/usePublicHousingStore';
import { adaptHousing } from '@/utils/adaptNotice';

// 업로드 데이터셋과 같은 팔레트를 쓴다. 공고 순서대로 돌려 쓴다.
const NOTICE_COLORS = [
  '#9b59b6',
  '#34495e',
  '#e74c3c',
  '#f39c12',
  '#3498db',
  '#2ecc71',
];

interface LHSidebarProps {
  onDataUploaded?: (data: ExtendedLocationData[])=> void;
}

export default function LHSidebar({ onDataUploaded }: LHSidebarProps) {
  const { data, isLoading, error } = useNoticesQuery();
  const { selectedLH, toggleSelection, isSelected, selectAll, clearSelections } = usePublicHousingStore();

  const notices = useMemo(() => data?.items ?? [], [data]);
  // 주택이 파싱된 공고만 지도에 띄울 수 있다.
  const mappable = useMemo(() => notices.filter((notice) => notice.unit_count > 0), [notices]);

  const selectedIds = useMemo(
    () => mappable.filter((notice) => selectedLH.has(notice.pan_id)).map((notice) => notice.pan_id),
    [mappable, selectedLH],
  );

  const { details, isLoading: isLoadingHousing } = useNoticeDetailQueries(selectedIds);

  const locations = useMemo(() => {
    return details.flatMap(({ notice, housing }, index) => adaptHousing(housing, {
      id: notice.pan_id,
      name: notice.name,
      color: NOTICE_COLORS[index % NOTICE_COLORS.length],
    }));
  }, [details]);

  useEffect(() => {
    if (!onDataUploaded) return;
    onDataUploaded(locations);
    window.dispatchEvent(new CustomEvent('locationDataUpdated', { detail: locations }));
  }, [locations, onDataUploaded]);

  const handleSelectAll = () => {
    if (selectedIds.length === mappable.length) {
      clearSelections('LH');
    } else {
      selectAll('LH', mappable.map((notice) => notice.pan_id));
    }
  };

  if (isLoading) {
    return (
      <div className="w-full bg-background rounded-lg shadow-lg p-4">
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent-1" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full bg-background rounded-lg shadow-lg p-4">
        <p className="text-red-500 text-sm">{'LH 공고 로딩 실패'}</p>
        <p className="text-gray-3 text-xs mt-1">{error.message}</p>
      </div>
    );
  }

  if (notices.length === 0) {
    return (
      <div className="w-full bg-background rounded-lg shadow-lg p-4">
        <p className="text-gray-3 text-sm">{'등록된 LH 공고가 없습니다.'}</p>
      </div>
    );
  }

  return (
    <div className="w-full bg-background rounded-lg shadow-lg flex flex-col max-h-[calc(100vh-200px)]">
      {/* Header */}
      <div className="p-4 border-b border-gray-7">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sub">{'LH 공고'}</h3>
          <span className="text-xs text-gray-3">{`총 ${ notices.length }건`}</span>
        </div>
        {mappable.length > 0 && (
          <button
            onClick={handleSelectAll}
            className="mt-2 text-xs text-accent-1 hover:underline"
          >
            {selectedIds.length === mappable.length ? '전체 해제' : '전체 선택'}
          </button>
        )}
      </div>

      {/* Notice List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {notices.map((notice) => {
          const selected = isSelected('LH', notice.pan_id);
          // 주택이 없는 공고는 눌러도 지도에 띄울 것이 없어 선택을 막는다.
          const disabled = notice.unit_count === 0;

          return (
            <div
              key={notice.pan_id}
              className={`p-3 rounded-lg border transition-all ${
                disabled
                  ? 'border-gray-7 opacity-50 cursor-not-allowed'
                  : selected
                    ? 'border-accent-1 bg-accent-1/5 cursor-pointer'
                    : 'border-gray-7 hover:border-gray-3 cursor-pointer'
              }`}
              onClick={() => !disabled && toggleSelection('LH', notice.pan_id)}
            >
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={disabled}
                  onChange={() => toggleSelection('LH', notice.pan_id)}
                  className="mt-1 cursor-pointer"
                  onClick={(e) => e.stopPropagation()}
                />
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-medium text-sub line-clamp-2">
                    {notice.name}
                  </h4>
                  <p className="text-xs text-gray-3 mt-1">
                    {`${ notice.start_date ?? '-' } ~ ${ notice.end_date ?? '-' }`}
                  </p>
                  <div className="flex items-center gap-1 mt-2">
                    {/* 마감된 공고도 함께 내려오므로 상태를 구분해 보여준다. */}
                    {notice.status && (
                      <span className={`inline-block px-2 py-1 text-xs rounded ${
                        notice.status === '공고중'
                          ? 'bg-accent-1/10 text-accent-1'
                          : 'bg-gray-8 text-gray-3'
                      }`}
                      >
                        {notice.status}
                      </span>
                    )}
                    <span className="inline-block px-2 py-1 text-xs bg-gray-8 text-gray-1 rounded">
                      {disabled ? '주택 정보 없음' : `주택 ${ notice.unit_count }건`}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-gray-7">
        <p className="text-xs text-gray-3">
          {isLoadingHousing
            ? '주택 정보를 불러오는 중...'
            : `선택된 공고 ${ selectedIds.length }개 · 지도 표시 ${ locations.length }건`}
        </p>
      </div>
    </div>
  );
}
