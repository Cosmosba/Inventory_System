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
