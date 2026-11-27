import type { MessageKey } from '../lib/i18n';
import type { EditorSelectionSummary } from '../editor/selection';
import type { SourceSelectionInfo } from '../editor/SourceModeEditor';
import type { EditorAccessMode, EditorMode } from '../lib/types';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { SelectMenu } from './SelectMenu';

import type { EditorAction } from '../editor/actions';

interface EditorToolbarProps {
  mode: EditorMode;
  accessMode: EditorAccessMode;
  fileReadOnly: boolean;
  summary: EditorSelectionSummary | null;
  sourceSelection: SourceSelectionInfo | null;
  focusMode: boolean;
  typewriterMode: boolean;
  t: (key: MessageKey) => string;
  onAction: (action: EditorAction) => void;
  onModeChange: (mode: EditorMode) => void;
  onAccessModeChange: (mode: EditorAccessMode) => void;
  onToggleFocus: () => void;
  onToggleTypewriter: () => void;
}

interface ToolButtonProps {
  icon: IconName;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolButton({ icon, label, active = false, disabled = false, onClick }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`editor-tool-button ${active ? 'is-active' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

export function EditorToolbar({
  mode,
  accessMode,
  fileReadOnly,
  summary,
  sourceSelection,
  focusMode,
  typewriterMode,
  t,
  onAction,
  onModeChange,
  onAccessModeChange,
  onToggleFocus,
  onToggleTypewriter
}: EditorToolbarProps) {
  const blockValue = summary?.headingLevel ? `heading${summary.headingLevel}` : summary?.blockType === 'code_block' ? 'code_block' : 'paragraph';
  const marks = summary?.marks;

  return (
    <>
      <div className="editor-toolbar" role="toolbar" aria-label={t('menu.edit')}>
        {accessMode === 'edit' && mode === 'live' ? (
          <>
            <div className="toolbar-group">
              <ToolButton icon="undo" label={t('command.undo')} disabled={!summary?.canUndo} onClick={() => onAction('undo')} />
              <ToolButton icon="redo" label={t('command.redo')} disabled={!summary?.canRedo} onClick={() => onAction('redo')} />
            </div>
            <span className="toolbar-separator" />
            <SelectMenu
              className="block-type-select"
              ariaLabel={t('editor.paragraph')}
              value={blockValue}
              options={[
                { value: 'paragraph', label: t('editor.paragraph') },
                { value: 'heading1', label: t('editor.heading1') },
                { value: 'heading2', label: t('editor.heading2') },
                { value: 'heading3', label: t('editor.heading3') },
                { value: 'heading4', label: t('editor.heading4') },
                { value: 'heading5', label: t('editor.heading5') },
                { value: 'heading6', label: t('editor.heading6') },
                { value: 'code_block', label: t('editor.codeBlock') }
              ]}
              onChange={(value) => {
                if (value === 'code_block') onAction('codeBlock');
                else if (value === 'paragraph') onAction('paragraph');
                else onAction(value as EditorAction);
              }}
            />
            <span className="toolbar-separator" />
            <div className="toolbar-group toolbar-marks">
              <ToolButton icon="bold" label={t('editor.bold')} active={marks?.strong} onClick={() => onAction('bold')} />
              <ToolButton icon="italic" label={t('editor.italic')} active={marks?.em} onClick={() => onAction('italic')} />
              <ToolButton icon="underline" label={t('editor.underline')} active={marks?.underline} onClick={() => onAction('underline')} />
              <ToolButton icon="strike" label={t('editor.strike')} active={marks?.strike} onClick={() => onAction('strike')} />
              <ToolButton icon="code" label={t('editor.code')} active={marks?.code} onClick={() => onAction('code')} />
              <ToolButton icon="highlight" label={t('editor.highlight')} active={marks?.highlight} onClick={() => onAction('highlight')} />
            </div>
            <span className="toolbar-separator" />
            <div className="toolbar-group toolbar-insert">
              <ToolButton icon="quote" label={t('editor.quote')} onClick={() => onAction('quote')} />
              <ToolButton icon="bulletList" label={t('editor.bulletList')} onClick={() => onAction('bulletList')} />
              <ToolButton icon="orderedList" label={t('editor.orderedList')} onClick={() => onAction('orderedList')} />
              <ToolButton icon="taskList" label={t('editor.taskList')} onClick={() => onAction('taskList')} />
              <ToolButton icon="table" label={t('editor.table')} onClick={() => onAction('table')} />
              <ToolButton icon="formula" label={t('editor.mathBlock')} onClick={() => onAction('mathBlock')} />
              <ToolButton icon="diagram" label={t('editor.diagram')} onClick={() => onAction('diagramBlock')} />
              <ToolButton icon="link" label={t('editor.link')} onClick={() => onAction('link')} />
              <ToolButton icon="image" label={t('editor.image')} onClick={() => onAction('image')} />
            </div>
          </>
        ) : (
          <div className={`source-mode-indicator ${accessMode === 'readonly' ? 'readonly-mode-indicator' : ''}`}>
            <Icon name={accessMode === 'readonly' ? 'lock' : 'source'} size={16} />
            <span>
              {accessMode === 'readonly'
                ? mode === 'live' ? t('status.readonlyPreview') : t('status.readonlySource')
                : t('command.source')}
            </span>
            {mode === 'source' && sourceSelection ? <small>{sourceSelection.line}:{sourceSelection.column}</small> : null}
          </div>
        )}

        <div className="toolbar-spacer" />
        <div className="toolbar-group toolbar-view">
          <ToolButton icon="searchReplace" label={t('command.find')} onClick={() => onAction('find')} />
          <ToolButton icon="focus" label={t('command.focus')} active={focusMode} onClick={onToggleFocus} />
          {accessMode === 'edit' ? <ToolButton icon="typewriter" label={t('command.typewriter')} active={typewriterMode} onClick={onToggleTypewriter} /> : null}
        </div>
        <span className="toolbar-separator" />
        <div className="mode-switch access-mode-switch" role="group" aria-label={t('editor.accessModeGroup')}>
          <button
            type="button"
            className={accessMode === 'edit' ? 'is-active' : ''}
            aria-pressed={accessMode === 'edit'}
            title={t('command.editMode')}
            disabled={fileReadOnly}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onAccessModeChange('edit')}
          >
            <Icon name="edit" size={15} />
            <span>{t('status.edit')}</span>
          </button>
          <button
            type="button"
            className={accessMode === 'readonly' ? 'is-active' : ''}
            aria-pressed={accessMode === 'readonly'}
            title={t('command.readOnlyMode')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onAccessModeChange('readonly')}
          >
            <Icon name="lock" size={15} />
            <span>{t('status.readonly')}</span>
          </button>
        </div>
        <span className="mode-group-separator" />
        <div className="mode-switch view-mode-switch" role="group" aria-label={t('editor.viewModeGroup')}>
          <button
            type="button"
            className={mode === 'live' ? 'is-active' : ''}
            aria-pressed={mode === 'live'}
            title={t('command.livePreview')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onModeChange('live')}
          >
            <Icon name="preview" size={15} />
            <span>{t('status.preview')}</span>
          </button>
          <button
            type="button"
            className={mode === 'source' ? 'is-active' : ''}
            aria-pressed={mode === 'source'}
            title={t('command.source')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onModeChange('source')}
          >
            <Icon name="source" size={15} />
            <span>{t('status.source')}</span>
          </button>
        </div>
      </div>

      {accessMode === 'edit' && mode === 'live' && summary?.inTable ? (
        <div className="table-contextbar" role="toolbar" aria-label={t('editor.table')}>
          <span className="contextbar-label">{t('editor.table')}</span>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableRowBefore')}>{t('editor.tableAddRow')}</button>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableColumnBefore')}>{t('editor.tableAddColumn')}</button>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableDeleteRow')}>{t('editor.tableDeleteRow')}</button>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableDeleteColumn')}>{t('editor.tableDeleteColumn')}</button>
          <span className="contextbar-separator" />
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableAlignLeft')}>{t('editor.tableAlignLeft')}</button>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableAlignCenter')}>{t('editor.tableAlignCenter')}</button>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableAlignRight')}>{t('editor.tableAlignRight')}</button>
          <span className="contextbar-separator" />
          <button type="button" className="danger-text" onMouseDown={(event) => event.preventDefault()} onClick={() => onAction('tableDelete')}>{t('editor.tableDelete')}</button>
        </div>
      ) : null}
    </>
  );
}






