'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
// import DebugSidebar from '@/components/navigation/DebugSidebar';
import { ExtendedLocationData } from '@/types';
import Logo from '@/components/icons/Logo';
import UploadSidebar from '@/components/navigation/UploadSidebar';
import LHSidebar from '@/components/navigation/LHSidebar';
import Tabs from '@/components/ui/Tabs';

interface NavigationWrapperProps {
  showAllMarkers: boolean;
  showDebugInfo: boolean;
  onToggleMarkers: ()=> void;
  onToggleDebugInfo: ()=> void;
  onDataUploaded: (data: ExtendedLocationData[])=> void;
}

// 공공기관 탭이 앞에 오고 업로드가 그 옆에 붙는다. SH·GH는 여기에 이어서 추가한다.
type TabType = 'LH' | '업로드';

const TABS: TabType[] = ['LH', '업로드'];

export default function NavigationWrapper({
  // showAllMarkers,
  // showDebugInfo,
  // onToggleMarkers,
  // onToggleDebugInfo,
  onDataUploaded,
}: NavigationWrapperProps) {
  const router = useRouter();
  // LH 공고는 아직 지도에 연결되지 않아 업로드를 기본 탭으로 둔다.
  const [activeTab, setActiveTab] = useState<TabType>('업로드');

  return (
    <>

      <div className="absolute left-6 top-5 flex flex-col gap-2 z-10 w-72">
        <header>
          <button
            onClick={() => router.push('/')}
            className="flex items-center gap-2 z-10"
          >
            <Logo />
            <h1 className="flex flex-col items-start font-bold text-stroke text-sub">
              {'지지집'}
              <span className="text-sm text-gray-1 mt-[-4px]">{'엑셀로 된 부동산 정보를 지도에 표출하세요'}</span>
            </h1>
          </button>
        </header>

        <Tabs
          tabs={TABS}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />

        {activeTab === 'LH' && <LHSidebar />}
        {activeTab === '업로드' && <UploadSidebar onDataUploaded={onDataUploaded} />}

        {/* <DebugSidebar
          showAllMarkers={showAllMarkers}
          showDebugInfo={showDebugInfo}
          onToggleMarkers={onToggleMarkers}
          onToggleDebugInfo={onToggleDebugInfo}
          /> */}
      </div>
      {/* <span className="text-xs text-gray-1 bg-gray-10">
        {JSON.stringify(lhData?.[1]?.dsList)}
      </span> */}
    </>
  );
}
