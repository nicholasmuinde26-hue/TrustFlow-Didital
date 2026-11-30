import AppError from '../../utils/AppError.js';
import { getObligationsReport, reportToCsv, reportFilename } from './contributionReport.service.js';

/**
 * GET /chamas/:chamaId/contribution-calendar/report
 *     ?from=YYYY-MM-DD &to=YYYY-MM-DD [&year=<fyId>] [&planId=<id>] [&format=json|csv]
 *
 * Treasurer reconciliation: assessed vs collected vs outstanding vs waived
 * vs reversed, per contribution and per member, plus confirmed payments in
 * the window. Leadership only - mounted behind requireChamaTreasurerOrChairperson.
 */
export const obligationReport = async (req, res, next) => {
  try {
    const format = String(req.query.format || 'json').toLowerCase();
    if (!['json', 'csv'].includes(format)) throw new AppError("format must be 'json' or 'csv'.", 400);

    const report = await getObligationsReport({
      chamaId: req.chama._id,
      from: req.query.from || null,
      to: req.query.to || null,
      yearId: req.query.year || null,
      planId: req.query.planId || null,
    });

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${reportFilename(report, 'csv')}"`);
      return res.send(reportToCsv(report));
    }
    return res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
};

export default { obligationReport };
