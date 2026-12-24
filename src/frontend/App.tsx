import { useEffect, useState } from 'react';
import { useAtom } from 'jotai';
import { Search, X } from 'lucide-react';
import { Sessions } from '@/frontend/components/Sessions';
import { Tabs } from '@/frontend/components/Tabs';
import { Windows } from '@/frontend/components/Windows';
import { Revalidator } from '@/frontend/components/Revalidator';
import { MessageHook } from '@/frontend/components/MessageHook';
import { searchQueryAtom } from '@/frontend/utils/atoms';

const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 600;

export default function App() {
  const [searchQuery, setSearchQuery] = useAtom(searchQueryAtom);
  const isFullTab = new URLSearchParams(window.location.search).get('mode') === 'tab';
  const [size, setSize] = useState({ width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT });

  useEffect(() => {
    if (isFullTab) return;

    const syncToWindow = async () => {
      try {
        const currentWin = await chrome.windows.getCurrent();
        const availW = currentWin.width ? Math.max(320, currentWin.width - 24) : DEFAULT_WIDTH;
        const availH = currentWin.height ? Math.max(300, currentWin.height - 90) : DEFAULT_HEIGHT;
        const viewW = window.innerWidth > 50 ? window.innerWidth : DEFAULT_WIDTH;
        const viewH = window.innerHeight > 50 ? window.innerHeight : DEFAULT_HEIGHT;

        const nextWidth = Math.min(DEFAULT_WIDTH, availW, viewW);
        const nextHeight = Math.min(DEFAULT_HEIGHT, availH, viewH);

        setSize((prev) =>
          prev.width === nextWidth && prev.height === nextHeight ? prev : { width: nextWidth, height: nextHeight }
        );
      } catch {
        // Ignore if windows API unavailable
      }
    };

    const timer = setTimeout(() => void syncToWindow(), 0);
    const onResize = () => void syncToWindow();
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [isFullTab]);

  return (
    <>
      <MessageHook />
      <Revalidator />
      <div
        style={isFullTab ? undefined : { width: `${size.width}px`, height: `${size.height}px` }}
        className={`${isFullTab ? 'w-screen h-screen' : ''} bg-[#121212] flex flex-col overflow-hidden`}
      >
        <div className='flex flex-1 min-h-0 min-w-0'>
          <div
            className={`${
              isFullTab ? 'w-[300px]' : 'w-[245px] max-w-[42%] min-w-[155px]'
            } shrink-0 border-r border-neutral-700 flex flex-col gap-2 min-h-0`}
          >
            <div className='px-4 py-3 border-b border-neutral-600 bg-[#1e1e1e]'>
              <h2 className='text-base sm:text-lg font-semibold font-orbitron tracking-widest text-neutral-300 text-shadow-2xs text-shadow-black truncate'>
                Shadow Manager
              </h2>
            </div>

            <div className='px-2.5 pt-1'>
              <div className='relative flex items-center bg-[#1a1a1a] border border-neutral-800 focus-within:border-neutral-600 rounded-md transition-colors'>
                <Search size={14} className='ms-2.5 text-neutral-500 shrink-0' aria-hidden='true' />
                <input
                  type='text'
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder='Filter sessions or tabs...'
                  className='w-full min-w-0 bg-transparent px-2 py-1.5 text-xs font-sansation text-neutral-200 placeholder:text-neutral-500 outline-none'
                />
                {searchQuery && (
                  <button
                    type='button'
                    onClick={() => setSearchQuery('')}
                    aria-label='Clear search'
                    className='me-2 text-neutral-500 hover:text-neutral-300 cursor-pointer shrink-0'
                  >
                    <X size={13} aria-hidden='true' />
                  </button>
                )}
              </div>
            </div>

            <div className='flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col gap-y-6 w-full'>
              <Windows />
              <Sessions />
            </div>
          </div>

          <div className='flex-1 min-w-0 min-h-0'>
            <Tabs isFullTab={isFullTab} />
          </div>
        </div>
      </div>
    </>
  );
}
