import { useAtom } from 'jotai';
import { Search, X } from 'lucide-react';
import { Sessions } from '@/frontend/components/Sessions';
import { Tabs } from '@/frontend/components/Tabs';
import { Windows } from '@/frontend/components/Windows';
import { Revalidator } from '@/frontend/components/Revalidator';
import { MessageHook } from '@/frontend/components/MessageHook';
import { searchQueryAtom } from '@/frontend/utils/atoms';

export default function App() {
  const [searchQuery, setSearchQuery] = useAtom(searchQueryAtom);

  return (
    <>
      <MessageHook />
      <Revalidator />
      <div className='w-200 h-150 bg-[#121212]'>
        <div className='flex w-full h-screen'>
          <div className='w-1/3 border-r border-neutral-700 flex flex-col gap-2'>
            <div className='px-4 py-3 border-b border-neutral-600 bg-[#1e1e1e]'>
              <h2 className='text-lg font-semibold font-orbitron tracking-widest text-neutral-300 text-shadow-2xs text-shadow-black'>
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
                  className='w-full bg-transparent px-2 py-1.5 text-xs font-sansation text-neutral-200 placeholder:text-neutral-500 outline-none'
                />
                {searchQuery && (
                  <button
                    type='button'
                    onClick={() => setSearchQuery('')}
                    aria-label='Clear search'
                    className='me-2 text-neutral-500 hover:text-neutral-300 cursor-pointer'
                  >
                    <X size={13} aria-hidden='true' />
                  </button>
                )}
              </div>
            </div>

            <div className='flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-y-6 w-full'>
              <Windows />
              <Sessions />
            </div>
          </div>

          <div className='flex-1'>
            <Tabs />
          </div>
        </div>
      </div>
    </>
  );
}
