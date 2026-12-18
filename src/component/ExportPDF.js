import html2canvas from "html2canvas";
import Highcharts from "highcharts";
import jsPDF from "jspdf";
import swal from "@sweetalert/with-react";

const TAB_RENDER_TIMEOUT = 1500;
const CHART_POLL_INTERVAL = 50;
const PAGE_MARGIN = 10;
const FIRST_PAGE_MARGIN = 8;
const BLOCK_GAP = 3;
const TAB_GAP = 5;

const INLINE_COLOR_PROPS = [
    "color",
    "background-color",
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
];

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

const isPaintedColor = (value) =>
    Boolean(value) &&
    value !== "transparent" &&
    value !== "rgba(0, 0, 0, 0)";

/*
 * Production serves dashboard CSS from a <link>. html2canvas clones the page
 * into an iframe that does not load that file, so flex, tab spacing, and
 * other layout rules disappear. cssRules is readable on the live page.
 * Copy it into the clone as a <style> tag. Cross-origin sheets (Leaflet,
 * Font Awesome) throw and are skipped.
 */
let sameOriginCssText = null;

const getSameOriginCssText = () => {
    if (sameOriginCssText !== null) return sameOriginCssText;

    let css = "";
    Array.from(document.styleSheets).forEach((sheet) => {
        if (sheet.disabled) return;

        let rules;
        try {
            rules = sheet.cssRules;
        } catch (error) {
            return;
        }
        if (!rules) return;

        Array.from(rules).forEach((rule) => {
            if (rule.cssText) css += `${rule.cssText}\n`;
        });
    });

    sameOriginCssText = css;
    return css;
};

const applyLiveStylesToClone = (clonedDocument) => {
    const css = getSameOriginCssText();
    if (!css || !clonedDocument?.head) return;

    const style = clonedDocument.createElement("style");
    style.setAttribute("data-pdf-export-css", "true");
    style.appendChild(clonedDocument.createTextNode(css));
    clonedDocument.head.appendChild(style);
};

/*
 * Production CSS is an external stylesheet. html2canvas clones the page into
 * an iframe that does not load that file, so colors defined as CSS variables
 * (card fill, headings, count numbers) are lost and the canvas stays white.
 * Copy the live computed colors onto the element as inline styles for the
 * capture, then restore the previous inline values.
 */
const inlineResolvedColors = (element) => {
    const restore = [];
    const nodes = [element, ...element.querySelectorAll("*")];

    nodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        if (node.closest(".highcharts-container, .leaflet-container")) return;

        const computed = window.getComputedStyle(node);

        INLINE_COLOR_PROPS.forEach((property) => {
            const value = computed.getPropertyValue(property);
            if (!isPaintedColor(value)) return;

            const previous = node.style.getPropertyValue(property);
            const priority = node.style.getPropertyPriority(property);

            node.style.setProperty(property, value, "important");
            restore.push([node, property, previous, priority]);
        });
    });

    return () => {
        for (let index = restore.length - 1; index >= 0; index -= 1) {
            const [node, property, previous, priority] = restore[index];
            if (previous) {
                node.style.setProperty(property, previous, priority);
            } else {
                node.style.removeProperty(property);
            }
        }
    };
};

const shouldIgnoreForCapture = (element, el) => {
    if (
        el.classList?.contains("pdf-exclude") ||
        el.classList?.contains("pdf-export-hide") ||
        el.classList?.contains("global-spinner-overlay")
    ) {
        return true;
    }

    if (element.contains(el) || el.contains(element)) return false;

    return (
        el.classList?.contains("leaflet-container") ||
        el.classList?.contains("highcharts-container")
    );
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
    const restoreColors = inlineResolvedColors(element);

    try {
        return await html2canvas(element, {
            scale: 1.5,
            useCORS: true,
            allowTaint: false,
            backgroundColor: "#ffffff",
            scrollX: -window.scrollX,
            scrollY: -window.scrollY,
            logging: false,
            imageTimeout: 3000,
            ignoreElements: (el) => shouldIgnoreForCapture(element, el),
            onclone: (clonedDocument) => {
                applyLiveStylesToClone(clonedDocument);
            },
        });
    } finally {
        restoreColors();
    }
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

    const addChildBlock = (child) => {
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
    };

    const mobileApp = Boolean(window.cordova);

    Array.from(root.children).forEach((child) => {
        /*
         * On the mobile app the heading is captured with the registration
         * cards so the first PDF page is not left with only the title.
         * The browser keeps the heading and the cards as separate blocks.
         */
        if (child.classList.contains("pdf-dashboard-intro")) {
            if (mobileApp) {
                addBlock(child);
                return;
            }
            Array.from(child.children).forEach(addChildBlock);
            return;
        }

        addChildBlock(child);
    });

    return blocks;
};

const setChartAnimation = (enabled) => {
    Highcharts.setOptions({
        chart: { animation: enabled },
        plotOptions: { series: { animation: enabled } },
    });
};

/*
 * A tab chart mounts its axes before the series marks exist. Wait until a
 * point, line, or area has a real size so HbA1c, Glucose, Lipid, and Thyroid
 * are not captured empty.
 */
const sectionChartReady = (sectionSelector) => {
    const section = getVisibleElement(sectionSelector);
    if (!section) return false;

    const marks = section.querySelectorAll(
        ".highcharts-series .highcharts-point, .highcharts-series .highcharts-graph, .highcharts-series .highcharts-area"
    );

    for (const mark of marks) {
        const rect = mark.getBoundingClientRect();
        if (rect.width > 1 && rect.height > 1) return true;
    }

    return Boolean(section.querySelector(".highcharts-no-data"));
};

const waitForSectionChart = async (sectionSelector) => {
    const deadline = performance.now() + TAB_RENDER_TIMEOUT;

    while (performance.now() < deadline) {
        if (sectionChartReady(sectionSelector)) return;
        await wait(CHART_POLL_INTERVAL);
    }
};

const setTabAndWait = async (callback, tabIndex, sectionSelector) => {
    if (!callback) return;

    callback(tabIndex);
    await nextPaint();
    await waitForSectionChart(sectionSelector);

    window.dispatchEvent(new Event("resize"));
    await nextPaint();
    await waitForSectionChart(sectionSelector);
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

        await setTabAndWait(onTabChange, tabIndex, sectionSelector);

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

    setChartAnimation(false);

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

        const fileName = "Registry-Dashboard-Overview.pdf";
        const pdfBlob = pdf.output("blob");

        const showAlert = (message, icon = "success") => {
            setTimeout(() => {
                const title = icon === "success" ? "Success" : "Error";
                swal({
                    title: t ? t(title) : title,
                    text: t ? t(message) : message,
                    icon,
                    button: t ? t("OK") : "OK",
                });
            }, 0);
        };

        const showSuccess = (message) => showAlert(message, "success");

        const uniqueUrls = (urls) =>
            urls.filter((url, index) => url && urls.indexOf(url) === index);

        const processIOSFileUrl = (fileUrl) => {
            let next = fileUrl || "";
            if (
                next.indexOf("http://localhost") !== -1 ||
                next.indexOf("http:/localhost") !== -1
            ) {
                const pathMatch =
                    next.match(/\/Users\/.*$/) || next.match(/\/var\/.*$/);
                if (pathMatch) next = `file://${pathMatch[0]}`;
            }
            try {
                return encodeURI(next);
            } catch (error) {
                return next;
            }
        };

        const openUrlsForEntry = (fileEntry) => {
            const nativeUrl = fileEntry.nativeURL || "";
            const file = window.cordova?.file || {};
            if (window.cordova.platformId !== "ios") {
                return uniqueUrls([nativeUrl]);
            }

            return uniqueUrls([
                processIOSFileUrl(nativeUrl),
                file.documentsDirectory
                    ? file.documentsDirectory + fileEntry.name
                    : "",
                fileEntry.fullPath ? `file://${fileEntry.fullPath}` : "",
                nativeUrl,
            ]);
        };

        const writePdf = (directoryUrl) =>
            new Promise((resolve, reject) => {
                window.resolveLocalFileSystemURL(
                    directoryUrl,
                    (directoryEntry) => {
                        directoryEntry.getFile(
                            fileName,
                            { create: true, exclusive: false },
                            (fileEntry) => {
                                fileEntry.createWriter((fileWriter) => {
                                    fileWriter.onwriteend = () =>
                                        resolve(fileEntry);
                                    fileWriter.onerror = reject;
                                    fileWriter.write(pdfBlob);
                                }, reject);
                            },
                            reject
                        );
                    },
                    reject
                );
            });

        const openSavedPdf = (fileEntry) => {
            const opener = window.cordova.plugins?.fileOpener2;
            if (!opener) return Promise.resolve(false);

            const urls = openUrlsForEntry(fileEntry);
            const tryOpen = (index) =>
                new Promise((resolve) => {
                    if (index >= urls.length) {
                        resolve(false);
                        return;
                    }

                    opener.open(urls[index], "application/pdf", {
                        success: () => resolve(true),
                        error: (error) => {
                            console.warn(
                                "PDF open failed:",
                                urls[index],
                                error
                            );
                            tryOpen(index + 1).then(resolve);
                        },
                    });
                });

            return tryOpen(0);
        };

        const sharePdf = async () => {
            if (
                !navigator.share ||
                typeof File === "undefined" ||
                !navigator.canShare
            ) {
                return false;
            }

            try {
                const shareFile = new File([pdfBlob], fileName, {
                    type: "application/pdf",
                });

                if (!navigator.canShare({ files: [shareFile] })) return false;

                await navigator.share({
                    title: "T1D Dashboard",
                    files: [shareFile],
                });
                return true;
            } catch (shareError) {
                if (shareError && shareError.name === "AbortError") return true;
                console.warn("PDF share cancelled/unavailable:", shareError);
                return false;
            }
        };

        const saveForCordova = async () => {
            const cordovaFile = window.cordova?.file;

            if (!window.cordova || !cordovaFile || !window.resolveLocalFileSystemURL) {
                return false;
            }

            const isIOS = window.cordova.platformId === "ios";
            const directoryCandidates = (
                isIOS
                    ? [
                          cordovaFile.documentsDirectory,
                          cordovaFile.dataDirectory,
                          cordovaFile.cacheDirectory,
                          cordovaFile.tempDirectory,
                      ]
                    : [cordovaFile.cacheDirectory, cordovaFile.dataDirectory]
            ).filter(Boolean);

            if (!directoryCandidates.length) return false;

            let fileEntry = null;
            let lastWriteError = null;

            for (const directoryUrl of directoryCandidates) {
                try {
                    fileEntry = await writePdf(directoryUrl);
                    break;
                } catch (error) {
                    lastWriteError = error;
                }
            }

            if (!fileEntry) {
                throw lastWriteError || new Error("Unable to save PDF");
            }

            const opened = await openSavedPdf(fileEntry);
            if (opened) {
                showSuccess("PDF generated successfully.");
                return true;
            }

            if (await sharePdf()) return true;

            showAlert(
                "PDF was saved, but it could not be opened.",
                "error"
            );
            return true;
        };

        try {
            const savedByCordova = await saveForCordova();

            if (!savedByCordova) {
                pdf.save(fileName);
                showSuccess("PDF generated successfully.");
            }
        } catch (saveError) {
            console.error("Cordova PDF save failed:", saveError);
            if (window.cordova) {
                showAlert("PDF could not be saved on this device.", "error");
            } else {
                pdf.save(fileName);
                showSuccess("PDF generated successfully.");
            }
        }
    } finally {
        setChartAnimation(true);
        window.scrollTo(scrollX, scrollY);
    }
};

export default exportPDF;
