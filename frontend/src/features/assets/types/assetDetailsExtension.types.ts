import type { ReactNode } from 'react'
import type { AssetDetails } from './asset.types'

/**
 * Renders the asset details page's assignment section. Provided by the
 * application (src/app/router) so that the asset feature does not depend on
 * the assignments feature, which itself builds on assets.
 *
 * `fallback` is the asset feature's own section (the few completed
 * assignments included in the asset's details); the renderer returns it when
 * it cannot show more, e.g. without permission to view assignments.
 */
export type AssetAssignmentSectionRenderer = (asset: AssetDetails, fallback: ReactNode) => ReactNode

/**
 * Renders the asset details page's maintenance section (the asset's
 * maintenance history and the "report maintenance" action), provided by the
 * application for the same reason: the maintenance feature builds on assets.
 */
export type AssetMaintenanceSectionRenderer = (asset: AssetDetails) => ReactNode
