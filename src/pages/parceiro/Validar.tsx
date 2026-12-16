import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeader } from '../../components/@core/PageHeader'
import { usePermission } from '../../features/auth/hooks/use-permission'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { PARTNER_TODAY_QUERY_KEY } from '../../features/partner/query-keys'
import { ConfirmDelivery } from '../../features/validation/components/ConfirmDelivery'
import { QrInput } from '../../features/validation/components/QrInput'
import { ValidationResult } from '../../features/validation/components/ValidationResult'
import { readScanMode, writeScanMode } from '../../features/validation/scan-mode'
import type { ScanMode } from '../../features/validation/scan-mode'
import { useReadVoucher } from '../../features/validation/hooks/use-read-voucher'
import { normalizeError, webErrorPresenter } from '../../lib/errors'
import type {
  ReadVoucherDetails,
  ReadVoucherResult,
  ScanInput,
} from '../../features/validation/types/validation.types'

type Step =
  | { kind: 'confirm'; scan: ScanInput; voucher: ReadVoucherDetails }
  | { kind: 'result'; result: ReadVoucherResult }

/**
 * Subtítulo por forma de leitura e por `canConsumeByCode` (PP-881): com a
 * permissão, a tela diz que aceita o código digitado. Na webcam não há campo,
 * e o modo fica salvo; sem a dica, quem usou a webcam nunca vê o código.
 */
const SUBTITLES: Record<ScanMode, { withCode: string; qrOnly: string }> = {
  gun: {
    withCode: 'Leia o QR com a pistola ou digite o código do voucher e tecle Enter.',
    qrOnly: 'Leia o QR do voucher com a pistola.',
  },
  webcam: {
    withCode: 'Aponte o QR do voucher para a webcam. Para digitar o código, use Pistola.',
    qrOnly: 'Aponte o QR do voucher para a webcam.',
  },
}

/**
 * `/parceiro/validar`: leitura do QR com a pistola (PP-611) -> conferência
 * (`ConfirmDelivery`, PP-618) -> baixa -> `ValidationResult` (PP-616). Uma
 * leitura recusada vai direto ao resultado; um `SUCCESS` da leitura abre a
 * conferência, que é quem consome. "Concluir entrega" e "Cancelar" devolvem o
 * foco ao campo; Enter/Esc por etapa (PP-670) vivem nos componentes de cada etapa.
 */
export function Validar() {
  const { can } = usePermission()
  const queryClient = useQueryClient()
  const { mutateAsync } = useReadVoucher()
  const [step, setStep] = useState<Step | null>(null)
  // Remonta o campo (foco + limpeza) ao fechar a conferência/entrega.
  const [fieldKey, setFieldKey] = useState(0)
  const [mode, setMode] = useState<ScanMode>(readScanMode)
  // Uma leitura só: aceitar o código, o subtítulo e o placeholder têm de concordar.
  const canCode = can('canConsumeByCode')
  // QR da webcam que levou a conferência/resultado: não é relido até sair do quadro.
  const [lastPayload, setLastPayload] = useState<string | null>(null)

  const chooseMode = (next: ScanMode) => {
    setMode(next)
    writeScanMode(next)
  }

  // Ordem de foco: campo -> conferência -> resultado. Ao trocar de etapa o campo
  // (ou o botão pressionado) desmonta e o foco cairia no <body>; vai para a ação
  // principal da etapa nova ("Confirmar entrega", "Concluir entrega" ou "Tentar
  // novamente", marcada com `data-primary-action`), para o Enter da pistola/teclado
  // seguir o ciclo. Sem botão habilitado, cai no contêiner da etapa.
  const stepRef = useRef<HTMLDivElement>(null)
  const stepKind = step?.kind
  useEffect(() => {
    if (!stepKind) return
    const primary = stepRef.current?.querySelector<HTMLElement>(
      '[data-primary-action]:not(:disabled)',
    )
    ;(primary ?? stepRef.current)?.focus()
  }, [stepKind])

  const backToField = useCallback(() => {
    setStep(null)
    setFieldKey((k) => k + 1)
  }, [])

  const onRead = useCallback(
    async (scan: ScanInput) => {
      setStep(null)
      setLastPayload(scan.method === 'QR' ? scan.qr_payload : null)
      const result = await mutateAsync(scan)
      if (result.outcome !== 'SUCCESS') {
        setStep({ kind: 'result', result })
      } else if (result.voucher_details) {
        setStep({ kind: 'confirm', scan, voucher: result.voucher_details })
      } else {
        // Sem os dados não há o que conferir, e dizer "Brinde validado" sem baixa seria falso.
        webErrorPresenter.present(normalizeError(new Error('READ SUCCESS sem voucher_details')), {
          title: 'Não foi possível ler o voucher',
        })
      }
    },
    [mutateAsync],
  )

  const conclude = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: PARTNER_TODAY_QUERY_KEY })
    backToField()
  }, [queryClient, backToField])

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: PARTNER_HOME }, { label: 'Validar voucher' }]}
        title="Validar voucher"
        subtitle={SUBTITLES[mode][canCode ? 'withCode' : 'qrOnly']}
      />
      {step?.kind !== 'confirm' && (
        <div role="group" aria-label="Forma de leitura" className="flex gap-2">
          {(['gun', 'webcam'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => chooseMode(m)}
              className={`min-h-11 rounded-full border py-2 px-5 text-sm font-semibold uppercase ${
                mode === m
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-card text-text-base hover:bg-surface'
              }`}
            >
              {m === 'gun' ? 'Pistola' : 'Webcam'}
            </button>
          ))}
        </div>
      )}
      {/* A câmera só existe na etapa de leitura: fora dela o QrInput desmonta e libera a stream. */}
      {(mode === 'webcam' ? step === null : step?.kind !== 'confirm') && (
        <QrInput
          key={fieldKey}
          canConsumeByCode={canCode}
          showCodeHint={canCode}
          onRead={onRead}
          source={mode}
          blockedPayload={lastPayload}
          onUseGun={() => chooseMode('gun')}
        />
      )}
      {step && (
        <div key={step.kind} ref={stepRef} tabIndex={-1} className="outline-none">
          {step.kind === 'confirm' ? (
            <ConfirmDelivery
              scan={step.scan}
              voucher={step.voucher}
              onCancel={backToField}
              onResult={(result) => setStep({ kind: 'result', result })}
            />
          ) : (
            <ValidationResult result={step.result} onRetry={backToField} onConclude={conclude} />
          )}
        </div>
      )}
    </div>
  )
}
