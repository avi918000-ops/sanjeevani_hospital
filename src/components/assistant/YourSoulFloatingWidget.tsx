import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { YourSoulChat, type YourSoulUiMessage } from './YourSoulChat';

interface YourSoulFloatingWidgetProps {
  messages: YourSoulUiMessage[];
  onAddMessages: (newMessages: YourSoulUiMessage[]) => void;
  onClearChat: () => void;
  onExpandFullScreen: () => void;
}

export const YourSoulFloatingWidget: React.FC<YourSoulFloatingWidgetProps> = ({
  messages,
  onAddMessages,
  onClearChat,
  onExpandFullScreen,
}) => {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label={dict.aiAssistant.assistantName}
          data-testid="your-soul-floating-drawer"
          style={{ right: '20px', bottom: '88px' }}
          className="fixed z-40 w-[calc(100vw-2.5rem)] sm:w-[420px] h-[540px] max-h-[75vh] rounded-[20px] border glass-panel overflow-hidden"
        >
          <YourSoulChat
            mode="floating"
            messages={messages}
            onAddMessages={onAddMessages}
            onClearChat={onClearChat}
            onExpandFullScreen={() => {
              setOpen(false);
              onExpandFullScreen();
            }}
            onCloseFloating={() => setOpen(false)}
          />
        </div>
      )}

      <button
        type="button"
        data-testid="your-soul-fab"
        aria-label={dict.aiAssistant.openAssistant}
        title={dict.aiAssistant.openAssistant}
        onClick={() => setOpen((prev) => !prev)}
        className="fixed z-40 inline-flex items-center justify-center rounded-full icon-tile-3d soft-btn transition-transform hover:scale-105 active:scale-95"
        style={{
          right: '20px',
          bottom: '20px',
          width: '56px',
          height: '56px',
          backgroundColor: 'var(--theme-primary)',
          color: 'var(--theme-primary-text)',
        }}
      >
        <Sparkles className="w-6 h-6 shrink-0" />
      </button>
    </>
  );
};
