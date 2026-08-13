import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import swal from "@sweetalert/with-react";

const RENDER_WAIT = 2200;
const TAB_RENDER_WAIT = 2000;
const PAGE_MARGIN = 10;
const FIRST_PAGE_MARGIN = 8;
const BLOCK_GAP = 3;
const TAB_GAP = 5;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const nextPaint = () =>
    new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
    );

const getVisibleElement = (selector) => {
    const elements = Array.from(document.querySelectorAll(selector));

    return elements.find((element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);

        return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden"
        );
    });
};

const captureElement = async (element) => {
    if (!element) {
        throw new Error("PDF element not found");
    }

    await nextPaint();

    /*
     * Keep the browser at its current scroll position while capturing.
     * Do NOT call scrollIntoView() here because it makes the page jump while
     * the PDF is being generated.
     */
    return html2canvas(element, {
        scale: 1.5,
        useCORS: true,
        allowTaint: false,
        backgroundColor: "#ffffff",
        scrollX: -window.scrollX,
        scrollY: -window.scrollY,
        logging: false,
        imageTimeout: 5000,
        ignoreElements: (el) =>
            el.classList?.contains("pdf-exclude") ||
            el.classList?.contains("pdf-export-hide"),
    });
};

const getCanvasSizeMm = (pdf, canvas) => {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const maxWidth = pageWidth - PAGE_MARGIN * 2;
    const scale = maxWidth / canvas.width;

    return {
        width: canvas.width * scale,
        height: canvas.height * scale,
    };
};

const addCanvasToCurrentPage = (pdf, canvas, usedHeightMm, gap = BLOCK_GAP) => {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const marginTop = usedHeightMm;
    const availableWidth = pageWidth - PAGE_MARGIN * 2;
    const availableHeight = pageHeight - marginTop - PAGE_MARGIN;

    const scale = Math.min(
        availableWidth / canvas.width,
        availableHeight / canvas.height
    );

    const imgWidth = canvas.width * scale;
    const imgHeight = canvas.height * scale;
    const x = (pageWidth - imgWidth) / 2;
    const y = marginTop;

    pdf.addImage(
        canvas.toDataURL("image/jpeg", 0.92),
        "JPEG",
        x,
        y,
        imgWidth,
        imgHeight,
        undefined,
        "FAST"
    );

    return usedHeightMm + imgHeight + gap;
};

/*
 * Add an element as a complete page only when it cannot be packed into the
 * current page. This is kept for safety/fallback use.
 */
const addCanvasSinglePage = (pdf, canvas, margin = PAGE_MARGIN) => {
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const availableWidth = pageWidth - margin * 2;
    const availableHeight = pageHeight - margin * 2;

    const scale = Math.min(
        availableWidth / canvas.width,
        availableHeight / canvas.height
    );

    const imgWidth = canvas.width * scale;
    const imgHeight = canvas.height * scale;

    const x = (pageWidth - imgWidth) / 2;
    const y = margin + Math.max(0, (availableHeight - imgHeight) / 2);

    pdf.addImage(
        canvas.toDataURL("image/jpeg", 0.92),
        "JPEG",
        x,
        y,
        imgWidth,
        imgHeight,
        undefined,
        "FAST"
    );
};

/*
 * Convert the dashboard DOM tree into safe visual blocks.
 *
 * Original DOM order is preserved.
 * Individual dashboard cards/chart rows are never split.
 */
const getDashboardBlocks = (dashboard) => {
    const root = dashboard.querySelector(".main-cdic-dashboard") || dashboard;
    const blocks = [];

    const addBlock = (element) => {
        if (!element) return;

        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);

        if (
            rect.width <= 0 ||
            rect.height <= 0 ||
            style.display === "none" ||
            style.visibility === "hidden"
        ) {
            return;
        }

        blocks.push(element);
    };

    Array.from(root.children).forEach((child) => {
        /* Header */
        if (child.classList.contains("d-flex")) {
            addBlock(child);
            return;
        }

        /* Count cards */
        if (child.classList.contains("MuiGrid-container")) {
            addBlock(child);
            return;
        }

        /* Main chart area: preserve each chart row as a complete block. */
        if (child.classList.contains("main-second-mainchartSection")) {
            Array.from(child.children).forEach((row) => addBlock(row));
            return;
        }

        /* Everything else stays in original order. */
        addBlock(child);
    });

    return blocks;
};

/*
 * Tab charts in this dashboard are rendered asynchronously. Some charts
 * (especially HbA1c, Glucose, Lipid Profile and Thyroid Profile) can have
 * an SVG in the DOM before their actual data has finished rendering.
 * Therefore we intentionally use a reliable render wait for tab captures
 * instead of trying to detect SVG stability.
 */
const setTabAndWait = async (callback, tabIndex) => {
    if (!callback) return;

    callback(tabIndex);

    // Let React/MUI commit the new selected tab.
    await nextPaint();

    // Allow the chart data and animation to finish rendering.
    await wait(TAB_RENDER_WAIT);

    // Recalculate chart dimensions after the tab becomes visible.
    window.dispatchEvent(new Event("resize"));
    await nextPaint();

    // Small final safety buffer before html2canvas.
    await wait(150);
};

const restoreTab = async (callback, tabIndex) => {
    if (!callback) return;

    callback(tabIndex);
    await nextPaint();
};

const getTabCount = (sectionSelector) => {
    const section = getVisibleElement(sectionSelector);

    if (!section) return 0;

    return Array.from(section.querySelectorAll(".MuiTab-root")).filter((tab) => {
        const style = window.getComputedStyle(tab);
        return (
            style.display !== "none" &&
            style.visibility !== "hidden"
        );
    }).length;
};

const getCurrentPageMargin = (pageNumber) =>
    pageNumber === 1 ? FIRST_PAGE_MARGIN : PAGE_MARGIN;

/*
 * Add a tab chart to the current page if the COMPLETE chart fits.
 * If it does not fit, create one new page and place the COMPLETE chart there.
 *
 * This is the important change for the Insulin/HbA1c/Glucose case:
 * if Insulin leaves enough room for HbA1c, HbA1c is placed immediately below
 * it instead of creating an unnecessary new page.
 */
const addTabCanvasInFlow = ({
    pdf,
    canvas,
    pageNumber,
    usedHeightMm,
    addNewPage,
}) => {
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginBottom = PAGE_MARGIN;
    const currentMarginTop = getCurrentPageMargin(pageNumber);

    const { height: naturalHeightMm } = getCanvasSizeMm(pdf, canvas);

    const remainingHeightMm =
        pageHeight - usedHeightMm - marginBottom;

    /* Current page has enough room: pack it here. */
    if (
        naturalHeightMm + TAB_GAP <= remainingHeightMm
    ) {
        usedHeightMm = addCanvasToCurrentPage(
            pdf,
            canvas,
            usedHeightMm,
            TAB_GAP
        );

        return {
            pageNumber,
            usedHeightMm,
        };
    }

    /* Not enough room: move the complete chart to a new page. */
    addNewPage();
    pageNumber += 1;
    usedHeightMm = getCurrentPageMargin(pageNumber);

    usedHeightMm = addCanvasToCurrentPage(
        pdf,
        canvas,
        usedHeightMm,
        TAB_GAP
    );

    return {
        pageNumber,
        usedHeightMm,
    };
};

/*
 * Export inactive tabs immediately after their corresponding active section.
 *
 * Unlike the previous implementation, inactive tabs are NOT automatically
 * forced onto a new page. They are packed into the remaining space when the
 * complete chart fits.
 */
const exportInactiveTabsAfterSection = async ({
    pdf,
    sectionSelector,
    onTabChange,
    activeTabValue,
    pageNumber,
    usedHeightMm,
    addNewPage,
}) => {
    if (!onTabChange) {
        return {
            pageNumber,
            usedHeightMm,
        };
    }

    const tabCount = getTabCount(sectionSelector);

    for (let tabIndex = 0; tabIndex < tabCount; tabIndex += 1) {
        if (tabIndex === activeTabValue) continue;

        await setTabAndWait(onTabChange, tabIndex);

        const section = getVisibleElement(sectionSelector);
        if (!section) continue;

        const canvas = await captureElement(section);

        const result = addTabCanvasInFlow({
            pdf,
            canvas,
            pageNumber,
            usedHeightMm,
            addNewPage,
        });

        pageNumber = result.pageNumber;
        usedHeightMm = result.usedHeightMm;
    }

    /* Restore the tab without waiting for chart animation because it is not captured. */
    await restoreTab(onTabChange, activeTabValue);

    return {
        pageNumber,
        usedHeightMm,
    };
};

export const exportPDF = async ({
    onBasicTabChange,
    onInsulinTabChange,
    basicTabValue = 0,
    insulinTabValue = 0,
    t,
} = {}) => {
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;

    const dashboard = getVisibleElement(".mainLandingHome");

    if (!dashboard) {
        console.error("Dashboard element not found");
        return;
    }

    const pdf = new jsPDF("p", "mm", "a4");

    let pageNumber = 1;
    let usedHeightMm = FIRST_PAGE_MARGIN;

    const addNewPage = () => {
        pdf.addPage();
        pageNumber += 1;
        usedHeightMm = PAGE_MARGIN;
    };

    try {
        const blocks = getDashboardBlocks(dashboard);

        if (!blocks.length) {
            throw new Error("No dashboard blocks found");
        }

        for (const block of blocks) {
            const canvas = await captureElement(block);

            const pageHeight = pdf.internal.pageSize.getHeight();
            const remainingHeightMm =
                pageHeight - usedHeightMm - PAGE_MARGIN;

            const { height: naturalHeightMm } = getCanvasSizeMm(
                pdf,
                canvas
            );

            /*
             * Keep the complete dashboard block together.
             * If it does not fit, move it to the next page.
             */
            if (
                naturalHeightMm + BLOCK_GAP > remainingHeightMm &&
                usedHeightMm > getCurrentPageMargin(pageNumber)
            ) {
                addNewPage();
            }

            usedHeightMm = addCanvasToCurrentPage(
                pdf,
                canvas,
                usedHeightMm,
                BLOCK_GAP
            );

            /*
             * Immediately after the active Insulin/HbA1c/Glucose section,
             * add the inactive tabs if they fit. Otherwise they start on the
             * next page. Continue with the original dashboard sequence after
             * those inactive tabs.
             */
            if (block.querySelector(".pdf-insulin-tabs-section")) {
                const result = await exportInactiveTabsAfterSection({
                    pdf,
                    sectionSelector: ".pdf-insulin-tabs-section",
                    onTabChange: onInsulinTabChange,
                    activeTabValue: insulinTabValue,
                    pageNumber,
                    usedHeightMm,
                    addNewPage,
                });

                pageNumber = result.pageNumber;
                usedHeightMm = result.usedHeightMm;
            }

            /*
             * Immediately after the active Basic/Lipid/Thyroid section,
             * add the inactive tabs using the same packing logic.
             */
            if (block.querySelector(".pdf-basic-tests-tabs-section")) {
                const result = await exportInactiveTabsAfterSection({
                    pdf,
                    sectionSelector: ".pdf-basic-tests-tabs-section",
                    onTabChange: onBasicTabChange,
                    activeTabValue: basicTabValue,
                    pageNumber,
                    usedHeightMm,
                    addNewPage,
                });

                pageNumber = result.pageNumber;
                usedHeightMm = result.usedHeightMm;
            }
        }

        /* Restore the original tab selections. */
        // if (onBasicTabChange) {
        //     await setTabAndWait(
        //         onBasicTabChange,
        //         basicTabValue
        //     );
        // }

        // if (onInsulinTabChange) {
        //     await setTabAndWait(
        //         onInsulinTabChange,
        //         insulinTabValue
        //     );
        // }
        if (onBasicTabChange) {
            await restoreTab(
                onBasicTabChange,
                basicTabValue
            );
        }

        if (onInsulinTabChange) {
            await restoreTab(
                onInsulinTabChange,
                insulinTabValue
            );
        }

        /* Restore browser scroll position. */
        window.scrollTo(scrollX, scrollY);
        await nextPaint();

        pdf.save("T1D-Dashboard.pdf");

        // Show one translated success popup after the PDF has been saved.
        setTimeout(() => {
            swal({
                title: t ? t("Success") : "Success",
                text: t
                    ? t("PDF generated successfully.")
                    : "PDF generated successfully.",
                icon: "success",
                button: t ? t("OK") : "OK",
            });
        }, 0);
    } finally {
        window.scrollTo(scrollX, scrollY);
    }
};

export default exportPDF;
