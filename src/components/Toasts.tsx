import React from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {useUI} from '../store';

export default function Toasts() {
  const toasts = useUI((s) => s.toasts);
  return (
    <div className="toasts">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className={'toast ' + t.kind} initial={{x: 80, opacity: 0}} animate={{x: 0, opacity: 1}} exit={{x: 60, opacity: 0}} transition={{type: 'spring', stiffness: 380, damping: 30}}>
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
